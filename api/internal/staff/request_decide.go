package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	mostRequests  = 500
	claimsAllowed = 3

	forClaim   = "A copyright claim says it uses someone else's work."
	forPicture = "It has a sexual picture of a real person who didn't agree to it."

	standing = `state in ('down', 'disputed', 'court', 'final')`
)

// hides requests about the reader and open ones passed to the admins
const mayRead = ` where ($1 or (
	not exists (select from takedown_places where request = one.number and account_id = $2)
	and (one.passed_at is null or one.settled_at is not null or one.withdrawn_at is not null)))`

// a claim on a work staff removed for another reason can't be disputed
const claimTookDown = `exists (
	select from takedown_places cause join takedown_requests asked on asked.number = cause.request
	 where cause.work_id = $1 and cause.took_down and cause.` + standing + ` and asked.about = 'copyright')`

func (s *Service) Requests(ctx context.Context, reader api.Account) ([]StaffRequest, error) {
	return s.readRequests(ctx, s.pool, "shown_works", mayRead+`
		 order by (one.withdrawn_at is null and (one.settled_at is null or exists (
		           select from takedown_places where request = one.number and state in ('disputed', 'court')))) desc,
		          one.number desc limit $3`, reader.Role == api.RoleAdmin, reader.ID, mostRequests)
}

func isOpen(one StaffRequest) bool {
	return one.CompleteAt != nil && one.Settled == nil && one.WithdrawnAt == nil
}

func (s *Service) decideRequest(
	ctx context.Context, actor api.Account, number int, decide func(tx pgx.Tx, one StaffRequest) error,
) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin deciding a takedown request: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := lockRequest(ctx, tx, number); err != nil {
		return err
	}
	found, err := s.readRequests(ctx, tx, "shown_works", mayRead+` and one.number = $3`,
		actor.Role == api.RoleAdmin, actor.ID, number)
	if err != nil {
		return err
	}
	if len(found) == 0 {
		return ErrRequestNotFound
	}
	if err := decide(tx, found[0]); err != nil {
		return err
	}
	return wrap("commit deciding a takedown request", tx.Commit(ctx))
}

func recordRequest(ctx context.Context, tx pgx.Tx, actor api.Account, action Action, one StaffRequest, reason string) error {
	done := deed{actor: actor.ID, action: action, workName: nameOfAll(one.Places), reason: reason, request: one.Number}
	if len(one.Places) == 1 && one.Places[0].Work != nil {
		if err := tx.QueryRow(ctx, `
			select account_id, (select id from works where id = work_id) from takedown_places where request = $1
		`, one.Number).Scan(&done.account, &done.work); err != nil {
			return fmt.Errorf("read who a takedown request is about: %w", err)
		}
	}
	return record(ctx, tx, done)
}

func (s *Service) AskSender(ctx context.Context, actor api.Account, number int, rawNote string) error {
	note, err := cleanReason(rawNote)
	if err != nil {
		return err
	}
	return s.decideRequest(ctx, actor, number, func(tx pgx.Tx, one StaffRequest) error {
		if !isOpen(one) {
			return ErrCaseNotFound
		}
		if err := updateRequest(ctx, tx, number,
			`asked_by = $2, asked_note = $3, asked_at = now(), complete_at = null, added = ''`, actor.ID, note); err != nil {
			return err
		}
		if err := recordRequest(ctx, tx, actor, ActionAskSender, one, note); err != nil {
			return err
		}
		return queueLetter(ctx, tx, number, askedLetter(number, note))
	})
}

func (s *Service) PassRequestOn(ctx context.Context, actor api.Account, number int, rawNote string) error {
	note, err := cleanReason(rawNote)
	if err != nil {
		return err
	}
	return s.decideRequest(ctx, actor, number, func(tx pgx.Tx, one StaffRequest) error {
		if !isOpen(one) {
			return ErrCaseNotFound
		}
		if err := updateRequest(ctx, tx, number,
			`passed_by = $2, passed_note = $3, passed_at = now()`, actor.ID, note); err != nil {
			return err
		}
		if err := recordRequest(ctx, tx, actor, ActionPassRequest, one, note); err != nil {
			return err
		}
		return tellRequest(ctx, tx, number, "Takedown request passed to the admins",
			"A moderator left it for an admin to decide.")
	})
}

func (s *Service) RefuseRequest(ctx context.Context, actor api.Account, number int, sent RefuseRequest) error {
	note, err := cleanReason(sent.Reason)
	if err != nil {
		return err
	}
	return s.decideRequest(ctx, actor, number, func(tx pgx.Tx, one StaffRequest) error {
		if !isOpen(one) {
			return ErrCaseNotFound
		}
		refused := []StaffRequest{one}
		if sent.Others {
			refused, err = s.readRequests(ctx, tx, "shown_works", mayRead+`
				 and lower(one.email) = lower($3) and one.complete_at is not null
				 and one.settled_at is null and one.withdrawn_at is null`,
				actor.Role == api.RoleAdmin, actor.ID, one.Sender.Email)
			if err != nil {
				return err
			}
		}
		for _, each := range refused {
			if err := settleRequest(ctx, tx, actor, each.Number, note); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `update takedown_places set state = 'up' where request = $1`, each.Number); err != nil {
				return fmt.Errorf("leave a work up: %w", err)
			}
			if err := recordRequest(ctx, tx, actor, ActionRefuseRequest, each, note); err != nil {
				return err
			}
			if err := queueLetter(ctx, tx, each.Number, refusedLetter(each, note)); err != nil {
				return err
			}
		}
		return nil
	})
}

// lock order is request, then works, then places
func lockWorks(ctx context.Context, tx pgx.Tx, works ...uuid.UUID) error {
	_, err := tx.Exec(ctx, `select from works where id = any($1) order by id for update`, works)
	return wrap("lock the works of a takedown request", err)
}

func settleRequest(ctx context.Context, tx pgx.Tx, actor api.Account, number int, note string) error {
	return updateRequest(ctx, tx, number, `settled_by = $2, settled_note = $3, settled_at = now()`, actor.ID, note)
}

// links may add works that hold a copy of a reported picture
func (s *Service) TakeDownRequested(ctx context.Context, actor api.Account, number int, links []string) error {
	return s.decideRequest(ctx, actor, number, func(tx pgx.Tx, one StaffRequest) error {
		if !isOpen(one) || len(links) == 0 || len(links) > 2*mostPlaces {
			return ErrCaseNotFound
		}
		added := false
		for _, link := range links {
			if slices.ContainsFunc(one.Places, func(place Place) bool { return place.Link == link }) {
				continue
			}
			copied, err := s.findPlace(ctx, tx, link)
			if err != nil {
				return err
			}
			if one.About != RequestAboutPicture || copied == nil {
				return ErrCaseNotFound
			}
			if copied.work == nil {
				return ErrDraftCopy
			}
			if err := addPlace(ctx, tx, number, *copied); err != nil {
				return err
			}
			links, added = append(links, copied.Link), true
		}
		if added {
			again, err := s.readRequests(ctx, tx, "shown_works", ` where one.number = $1`, number)
			if err != nil {
				return err
			}
			one = again[0]
		}
		works := make([]uuid.UUID, 0, len(one.Places))
		for _, place := range one.Places {
			if place.Work != nil {
				works = append(works, place.Work.ID)
			}
		}
		if err := lockWorks(ctx, tx, works...); err != nil {
			return err
		}
		var down []Place
		recorded := false
		claims := map[uuid.UUID]int{}
		for _, place := range one.Places {
			state, tookDown := PlaceStateUp, false
			if slices.Contains(links, place.Link) {
				state = PlaceStateDown
				down = append(down, place)
				if place.Work != nil {
					var err error
					if tookDown, err = s.takeDownFor(ctx, tx, actor, one, place.Work.ID, claims); err != nil {
						return err
					}
					recorded = recorded || tookDown
				}
			}
			if _, err := tx.Exec(ctx, `
				update takedown_places set state = $3, took_down = $4 where request = $1 and link = $2
			`, number, place.Link, state, tookDown); err != nil {
				return fmt.Errorf("settle a place of a takedown request: %w", err)
			}
		}
		if err := settleRequest(ctx, tx, actor, number, ""); err != nil {
			return err
		}
		if !recorded {
			if err := recordRequest(ctx, tx, actor, ActionSettleRequest, one, ""); err != nil {
				return err
			}
		}
		for account, count := range claims {
			if count >= claimsAllowed {
				if err := passClaims(ctx, tx, actor, account, number, count); err != nil {
					return err
				}
			}
		}
		return queueLetter(ctx, tx, number, takenDownLetter(one, down))
	})
}

// false when the work was already down
func (s *Service) takeDownFor(
	ctx context.Context, tx pgx.Tx, actor api.Account, one StaffRequest, work uuid.UUID, claims map[uuid.UUID]int,
) (bool, error) {
	reason, kind := forClaim, "Copyright claim"
	if one.About == RequestAboutPicture {
		reason, kind = forPicture, "Sexual picture of someone"
	}
	answers := &requestAnswer{number: one.Number, onRecord: fmt.Sprintf("%s, request %d.", kind, one.Number)}
	uphold := func(owner pgtype.UUID) error {
		if one.About == RequestAboutPicture {
			answers.words = notify.Words{Picture: true}
			return nil
		}
		answers.words = notify.Words{Claimant: one.Sender.Name}
		if !owner.Valid {
			return nil
		}
		if _, err := tx.Exec(ctx, `
			insert into upheld_claims (account_id, request, work_id) values ($1, $2, $3) on conflict do nothing
		`, owner, one.Number, work); err != nil {
			return fmt.Errorf("count an upheld claim: %w", err)
		}
		if err := tx.QueryRow(ctx, `select count(distinct request) from upheld_claims where account_id = $1`, owner).Scan(&answers.words.Claims); err != nil {
			return fmt.Errorf("read upheld claims: %w", err)
		}
		claims[owner.Bytes] = answers.words.Claims
		return nil
	}
	err := carryOut(ctx, tx, actor, work, reason, decision{
		action: ActionTakeDown, outcome: OutcomeTakenDown, notice: notify.WorkTakenDown, answers: answers,
		change: func(ctx context.Context, tx pgx.Tx) (pgtype.UUID, string, error) {
			owner, name, err := moveDown(ctx, tx, actor.ID, work, reason)
			if err != nil {
				return owner, name, err
			}
			return owner, name, uphold(owner)
		},
	})
	if !errors.Is(err, ErrWorkNotFound) {
		return err == nil, err
	}
	var owner pgtype.UUID
	var name string
	err = tx.QueryRow(ctx, `
		select owner_id, name from shown_works where id = $1 and taken_down_at is not null and ($2 or `+claimTookDown+`)
	`, work, one.About == RequestAboutPicture).Scan(&owner, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read a work that is already down: %w", err)
	}
	if err := uphold(owner); err != nil || !owner.Valid {
		return false, err
	}
	answers.words.WorkName, answers.words.Reason = name, reason
	account := uuid.UUID(owner.Bytes)
	return false, notify.Record(ctx, tx, notify.Event{
		Type: notify.WorkTakenDown, Account: &account, Work: &work, Words: answers.words,
	})
}

func passClaims(ctx context.Context, tx pgx.Tx, actor api.Account, account uuid.UUID, number, count int) error {
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `
		insert into cases (account_id, passed_by, passed_note, passed_at) values ($1, $2, $3, now())
		on conflict (account_id) where closed_at is null and work_id is null and setup_id is null do update
		   set passed_by = excluded.passed_by, passed_at = excluded.passed_at,
		       passed_note = concat_ws(E'\n', cases.passed_note, excluded.passed_note)
		returning id
	`, account, actor.ID, fmt.Sprintf("They have %d upheld claims, and three close an account. The last one is request %d.", count, number)).Scan(&id); err != nil {
		return fmt.Errorf("pass upheld claims to the admins: %w", err)
	}
	return tellStaff(ctx, tx, id, "Too many upheld claims", "An admin has to close the account.")
}

func (s *Service) CheckCourt(ctx context.Context, actor api.Account, number int, sent CourtDecision) error {
	return s.decideRequest(ctx, actor, number, func(tx pgx.Tx, one StaffRequest) error {
		at := slices.IndexFunc(one.Places, func(place Place) bool {
			return place.Link == sent.Link && place.State == PlaceStateCourt
		})
		if at < 0 {
			return ErrCaseNotFound
		}
		place := one.Places[at]
		set, action, letter := `state = 'final'`, ActionAcceptCourtCase, courtLetter(place)
		if !sent.Found {
			set = `state = 'disputed', court_name = null, court_number = null, court_at = null`
			action, letter = ActionRefuseCourtCase, noCourtLetter(place)
		}
		var account *uuid.UUID
		if err := tx.QueryRow(ctx, `
			update takedown_places set `+set+` where request = $1 and link = $2 returning account_id
		`, number, sent.Link).Scan(&account); err != nil {
			return fmt.Errorf("decide about a court case: %w", err)
		}
		if err := touchRequest(ctx, tx, number); err != nil {
			return err
		}
		about := one
		about.Places = []Place{place}
		if err := recordRequest(ctx, tx, actor, action, about, place.Court.Name+", "+place.Court.Number); err != nil {
			return err
		}
		if sent.Found && account != nil {
			if err := notify.Record(ctx, tx, notify.Event{
				Type: notify.WorkKeptDown, Account: account, Work: &place.Work.ID,
				Words: notify.Words{WorkName: place.Work.Name, Claimant: one.Sender.Name},
			}); err != nil {
				return err
			}
		}
		return queueLetter(ctx, tx, number, letter)
	})
}

func (h *Handlers) GetRequests(c *gin.Context) {
	reader, ok := api.Staff(c, "read takedown requests")
	if !ok {
		return
	}
	found, err := h.staff.Requests(c.Request.Context(), reader)
	if err != nil {
		api.Fail(c, err, "The takedown requests didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, StaffRequests{Requests: found})
}

func (h *Handlers) TakeDownRequested(c *gin.Context) {
	var sent TakeDownRequest
	h.decideRequest(c, &sent, func(ctx context.Context, actor api.Account, number int) error {
		return h.staff.TakeDownRequested(ctx, actor, number, sent.Links)
	})
}

func (h *Handlers) RefuseRequest(c *gin.Context) {
	var sent RefuseRequest
	h.decideRequest(c, &sent, func(ctx context.Context, actor api.Account, number int) error {
		return h.staff.RefuseRequest(ctx, actor, number, sent)
	})
}

func (h *Handlers) AskSender(c *gin.Context) {
	var sent DecisionRequest
	h.decideRequest(c, &sent, func(ctx context.Context, actor api.Account, number int) error {
		return h.staff.AskSender(ctx, actor, number, sent.Reason)
	})
}

func (h *Handlers) PassRequestOn(c *gin.Context) {
	var sent DecisionRequest
	h.decideRequest(c, &sent, func(ctx context.Context, actor api.Account, number int) error {
		return h.staff.PassRequestOn(ctx, actor, number, sent.Reason)
	})
}

func (h *Handlers) CheckCourtCase(c *gin.Context) {
	var sent CourtDecision
	h.decideRequest(c, &sent, func(ctx context.Context, actor api.Account, number int) error {
		return h.staff.CheckCourt(ctx, actor, number, sent)
	})
}

func (h *Handlers) decideRequest(c *gin.Context, body any, decide func(ctx context.Context, actor api.Account, number int) error) {
	number, ok := api.PathNumber(c, "number")
	if !ok {
		return
	}
	actor, ok := api.Staff(c, "decide about takedown requests")
	if !ok || !api.ReadBoundedJSON(c, body, formBytes, "That's too long to send.") {
		return
	}
	err := decide(c.Request.Context(), actor, number)
	if errors.Is(err, ErrRequestNotFound) {
		err = ErrCaseNotFound
	}
	answerDecision(c, err)
}

func nameOfAll(places []Place) string {
	if len(places) == 0 {
		return "nothing"
	}
	name := nameOfPlace(places[0])
	switch more := len(places) - 1; more {
	case 0:
		return name
	case 1:
		return name + " and 1 other"
	default:
		return fmt.Sprintf("%s and %d others", name, more)
	}
}

func nameOfPlace(place Place) string {
	switch {
	case place.Work != nil:
		return place.Work.Name
	case place.Profile != "":
		return "@" + place.Profile
	}
	_, bare, _ := strings.Cut(place.Link, "://")
	return bare
}
