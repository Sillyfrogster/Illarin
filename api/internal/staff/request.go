package staff

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/limit"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	requestKeyHeader = "X-Takedown-Key"
	mostPlaces       = 50
	requestsADay     = 10
	connectionsADay  = 20
	formBytes        = 128 << 10
	timeToAct        = 48 * time.Hour
	timeToSue        = 14 * 24 * time.Hour

	mustBeTrue = "Tick this if it's true."
	needSigned = "Type your name to sign."
	signAsName = "This has to match your full name above."
)

var (
	ErrRequestNotFound = errors.New("takedown request not found")
	ErrRequestMoved    = errors.New("the takedown request has moved on")

	workPath    = regexp.MustCompile(`^/a/([0-9a-fA-F-]{36})(?:/|$)`)
	profilePath = regexp.MustCompile(`^/@([A-Za-z0-9._-]+)(?:/|$)`)
	postPath    = regexp.MustCompile(`^/blog/([^/]+)/?$`)
	knownHosts  = []string{"illarin.com", "www.illarin.com", "illarin.xyz", "www.illarin.xyz"}
)

func (s *Service) requestKey(number int) string {
	mac := hmac.New(sha256.New, s.linkKey)
	fmt.Fprintf(mac, "takedown request:%d", number)
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func (s *Service) opens(number int, key string) bool {
	return hmac.Equal([]byte(s.requestKey(number)), []byte(key))
}

func oneLine(raw string) string { return strings.Join(strings.Fields(raw), " ") }

type rule struct {
	field string
	value *string
	most  int
	need  string
}

// line breaks survive only where most is over 200
func cleanFields(rules ...rule) error {
	for _, one := range rules {
		value := *one.value
		if one.most <= 200 {
			value = oneLine(value)
		}
		value, err := cleanText(one.field, value, one.most)
		if err != nil {
			return err
		}
		if value == "" && one.need != "" {
			return fieldError{one.field, one.need}
		}
		*one.value = value
	}
	return nil
}

func cleanSignature(name, signed string) error {
	if !strings.EqualFold(name, signed) {
		return fieldError{"signed", signAsName}
	}
	return nil
}

func cleanForm(sent RequestForm) (RequestForm, error) {
	if sent.About != RequestAboutPicture && sent.About != RequestAboutCopyright {
		return sent, fieldError{"about", "Choose what should come down."}
	}
	if len(sent.Links) == 0 || len(sent.Links) > mostPlaces {
		return sent, fieldError{"places", fmt.Sprintf("Send between 1 and %d links.", mostPlaces)}
	}
	if err := cleanFields(
		rule{"signed", &sent.Signed, 200, needSigned},
		rule{"email", &sent.Email, 320, "Enter an email address we can write to."},
	); err != nil {
		return sent, err
	}
	if parsed, err := mail.ParseAddress(sent.Email); err != nil || parsed.Address != sent.Email {
		return sent, fieldError{"email", "Enter an email address we can write to."}
	}
	if !sent.Faith {
		return sent, fieldError{"faith", mustBeTrue}
	}
	if sent.About == RequestAboutPicture {
		sent.Name, sent.Address, sent.Phone, sent.WhatLink = sent.Signed, "", "", ""
		return sent, cleanFields(rule{"what", &sent.What, 500, ""}, rule{"forWhom", &sent.ForWhom, 200, ""})
	}
	if !sent.Truth {
		return sent, fieldError{"truth", mustBeTrue}
	}
	sent.ForWhom = ""
	if err := cleanFields(
		rule{"what", &sent.What, 1000, "Say what your work is."},
		rule{"whatLink", &sent.WhatLink, addressLimit, ""},
		rule{"name", &sent.Name, 200, "Enter your full name."},
		rule{"address", &sent.Address, 500, "Enter your address."},
		rule{"phone", &sent.Phone, 50, "Enter your phone number."},
	); err != nil {
		return sent, err
	}
	if sent.WhatLink != "" && !isWebLink(sent.WhatLink) {
		return sent, fieldError{"whatLink", wholeLink}
	}
	return sent, cleanSignature(sent.Name, sent.Signed)
}

type foundPlace struct {
	Place
	account *uuid.UUID
}

// nil means the address is not on Illarin
func (s *Service) findPlace(ctx context.Context, q db.DBTX, works, typed string) (*foundPlace, error) {
	typed = strings.TrimSpace(typed)
	bare := strings.TrimPrefix(strings.TrimPrefix(typed, "https://"), "http://")
	address, err := url.Parse("https://" + bare)
	home, homeErr := url.Parse(s.works.SiteURL())
	if err != nil || homeErr != nil || len(typed) > addressLimit {
		return nil, nil
	}
	if host := strings.ToLower(address.Host); host == "" || (host != home.Host && !slices.Contains(knownHosts, host)) {
		return nil, nil
	}
	link := s.works.SiteURL() + address.EscapedPath()
	if address.RawQuery != "" {
		link += "?" + address.RawQuery
	}
	found := foundPlace{Place: Place{Link: link, State: PlaceStateWaiting}}
	if named := profilePath.FindStringSubmatch(address.Path); named != nil {
		var id uuid.UUID
		var handle string
		err := q.QueryRow(ctx, `select id, username from users where username = lower($1)`, named[1]).Scan(&id, &handle)
		if errors.Is(err, pgx.ErrNoRows) {
			return &found, nil
		}
		found.Profile, found.account = handle, &id
		return &found, wrap("find a profile someone asked about", err)
	}
	if named := postPath.FindStringSubmatch(address.Path); named != nil {
		err := q.QueryRow(ctx, `select author_id from posts where slug = $1`, named[1]).Scan(&found.account)
		if errors.Is(err, pgx.ErrNoRows) {
			err = nil
		}
		return &found, wrap("find a post someone asked about", err)
	}
	named := workPath.FindStringSubmatch(address.Path)
	if named == nil {
		return &found, nil
	}
	id, err := uuid.Parse(named[1])
	if err != nil {
		return &found, nil
	}
	found.Link = s.works.SiteURL() + "/a/" + id.String()
	err = q.QueryRow(ctx, `select owner_id from works where id = $1`, id).Scan(&found.account)
	if errors.Is(err, pgx.ErrNoRows) {
		return &found, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find a work someone asked about: %w", err)
	}
	work := PlaceWork{ID: id}
	var cover *uuid.UUID
	err = q.QueryRow(ctx, `
		select work.name, work.type, work.is_nsfw, work.cover_media_id, coalesce(creator.username, '')
		  from `+works+` work left join users creator on creator.id = work.owner_id where work.id = $1
	`, id).Scan(&work.Name, &work.Type, &work.Adult, &cover, &work.Creator)
	if errors.Is(err, pgx.ErrNoRows) {
		return &found, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read a work someone asked about: %w", err)
	}
	work.Cover = s.coverOf(cover, work.Adult)
	found.Work = &work
	return &found, nil
}

func (s *Service) coverOf(cover *uuid.UUID, adult bool) string {
	if cover == nil {
		return ""
	}
	return s.works.ImageAddress(*cover, "thumb", adult, false)
}

func wrap(doing string, err error) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("%s: %w", doing, err)
}

func addPlace(ctx context.Context, tx pgx.Tx, number int, place foundPlace) error {
	var work *uuid.UUID
	var name, kind string
	if place.Work != nil {
		work, name, kind = &place.Work.ID, place.Work.Name, place.Work.Type
	}
	_, err := tx.Exec(ctx, `
		insert into takedown_places (request, position, link, profile, work_id, work_name, work_type, account_id)
		select $1, count(*) + 1, $2, $3, $4, $5, $6, $7 from takedown_places where request = $1
		on conflict (request, link) do nothing
	`, number, place.Link, place.Profile, work, name, kind, place.account)
	return wrap("keep a place in a takedown request", err)
}

func (s *Service) SendRequest(ctx context.Context, sent RequestForm) (SentRequest, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return SentRequest{}, fmt.Errorf("begin a takedown request: %w", err)
	}
	defer tx.Rollback(ctx)
	var number int
	if err := tx.QueryRow(ctx, `
		insert into takedown_requests (about, what, what_link, for_whom, name, email, address, phone)
		values ($1, $2, $3, $4, $5, $6, $7, $8) returning number
	`, sent.About, sent.What, sent.WhatLink, sent.ForWhom, sent.Name, sent.Email, sent.Address, sent.Phone).Scan(&number); err != nil {
		return SentRequest{}, fmt.Errorf("keep a takedown request: %w", err)
	}
	for _, link := range sent.Links {
		place, err := s.findPlace(ctx, tx, "linked_works", link)
		if err != nil {
			return SentRequest{}, err
		}
		if place == nil {
			return SentRequest{}, fieldError{"places", "One of the links isn't on Illarin, and we can only take down what is."}
		}
		if err := addPlace(ctx, tx, number, *place); err != nil {
			return SentRequest{}, err
		}
	}
	due := time.Now().Add(timeToAct)
	if err := queueLetter(ctx, tx, number, receivedLetter(number, due)); err != nil {
		return SentRequest{}, err
	}
	what, line := "New takedown request", "Copyright claim."
	if sent.About == RequestAboutPicture {
		what, line = "Urgent takedown request", "Sexual picture of someone."
	}
	if err := tellRequest(ctx, tx, number, what, line+" Decide by "+onTime(due)+"."); err != nil {
		return SentRequest{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return SentRequest{}, fmt.Errorf("commit a takedown request: %w", err)
	}
	return SentRequest{Number: number, Key: s.requestKey(number)}, nil
}

const requestColumns = `
	select one.number, one.about, one.what, one.what_link, one.for_whom, one.name, one.email, one.address, one.phone,
	       one.sent_at, one.complete_at, one.added, one.withdrawn_at,
	       coalesce(asker.username, ''), one.asked_at, one.asked_note,
	       coalesce(passer.username, ''), one.passed_at, one.passed_note,
	       coalesce(settler.username, ''), one.settled_at, one.settled_note
	  from takedown_requests one
	  left join users asker on asker.id = one.asked_by
	  left join users passer on passer.id = one.passed_by
	  left join users settler on settler.id = one.settled_by`

// covers come only from the works view the caller names
func (s *Service) readRequests(ctx context.Context, q db.DBTX, works, which string, values ...any) ([]StaffRequest, error) {
	rows, err := q.Query(ctx, requestColumns+which, values...)
	if err != nil {
		return nil, fmt.Errorf("read takedown requests: %w", err)
	}
	found, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (StaffRequest, error) {
		var one StaffRequest
		var askedBy, passedBy, settledBy string
		var askedAt, passedAt, settledAt *time.Time
		var asked, passed, settled *string
		err := row.Scan(&one.Number, &one.About, &one.What, &one.WhatLink, &one.ForWhom,
			&one.Sender.Name, &one.Sender.Email, &one.Sender.Address, &one.Sender.Phone,
			&one.SentAt, &one.CompleteAt, &one.Added, &one.WithdrawnAt,
			&askedBy, &askedAt, &asked, &passedBy, &passedAt, &passed, &settledBy, &settledAt, &settled)
		one.Asked, one.Passed = noteAt(askedBy, askedAt, asked), noteAt(passedBy, passedAt, passed)
		one.Settled, one.Places, one.Claims = noteAt(settledBy, settledAt, settled), []Place{}, map[string]int{}
		return one, err
	})
	if err != nil {
		return nil, fmt.Errorf("read takedown requests: %w", err)
	}
	at := make(map[int]*StaffRequest, len(found))
	numbers := make([]int, 0, len(found))
	for i := range found {
		at[found[i].Number] = &found[i]
		numbers = append(numbers, found[i].Number)
	}
	rows, err = q.Query(ctx, `
		select place.request, place.link, place.state, place.profile, place.work_id, place.work_name, place.work_type,
		       coalesce(owner.username, ''), coalesce(work.is_nsfw, false), work.cover_media_id,
		       place.dispute_name, place.dispute_address, place.dispute_phone, place.disputed_at, place.back_at,
		       place.court_name, place.court_number, place.court_at,
		       (select count(*)::int from upheld_claims where account_id = place.account_id)
		  from takedown_places place
		  left join users owner on owner.id = place.account_id
		  left join `+works+` work on work.id = place.work_id
		 where place.request = any($1) order by place.request, place.position
	`, numbers)
	if err != nil {
		return nil, fmt.Errorf("read the places of takedown requests: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var number, claims int
		var place Place
		var id, cover *uuid.UUID
		var work PlaceWork
		var disputer, address, phone, court, caseNumber *string
		var disputedAt, backAt, courtAt *time.Time
		if err := rows.Scan(&number, &place.Link, &place.State, &place.Profile, &id, &work.Name, &work.Type,
			&work.Creator, &work.Adult, &cover, &disputer, &address, &phone, &disputedAt, &backAt,
			&court, &caseNumber, &courtAt, &claims); err != nil {
			return nil, fmt.Errorf("read a place of a takedown request: %w", err)
		}
		if id != nil {
			work.ID, work.Cover = *id, s.coverOf(cover, work.Adult)
			place.Work = &work
			if work.Creator != "" {
				at[number].Claims[work.Creator] = claims
			}
		}
		if disputedAt != nil {
			place.Dispute = &Dispute{Name: *disputer, Address: *address, Phone: *phone, At: *disputedAt, Until: *backAt}
		}
		if courtAt != nil {
			place.Court = &CourtCase{Name: *court, Number: *caseNumber, At: *courtAt}
		}
		at[number].Places = append(at[number].Places, place)
	}
	return found, wrap("read the places of takedown requests", rows.Err())
}

func (s *Service) requestForSender(ctx context.Context, q db.DBTX, number int, key string) (TakedownRequest, error) {
	if !s.opens(number, key) {
		return TakedownRequest{}, ErrRequestNotFound
	}
	found, err := s.readRequests(ctx, q, "linked_works", ` where one.number = $1`, number)
	if err != nil {
		return TakedownRequest{}, err
	}
	if len(found) == 0 {
		return TakedownRequest{}, ErrRequestNotFound
	}
	one := found[0].TakedownRequest
	for _, note := range []*CaseNote{one.Asked, one.Settled} {
		if note != nil {
			note.By = ""
		}
	}
	return one, nil
}

func lockRequest(ctx context.Context, tx pgx.Tx, number int) error {
	_, err := tx.Exec(ctx, `select from takedown_requests where number = $1 for update`, number)
	return wrap("lock a takedown request", err)
}

func (s *Service) changeOwn(
	ctx context.Context, number int, key string, change func(tx pgx.Tx, one TakedownRequest) error,
) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin changing a takedown request: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := lockRequest(ctx, tx, number); err != nil {
		return err
	}
	one, err := s.requestForSender(ctx, tx, number, key)
	if err != nil {
		return err
	}
	if err := change(tx, one); err != nil {
		return err
	}
	return wrap("commit changing a takedown request", tx.Commit(ctx))
}

func updateRequest(ctx context.Context, tx pgx.Tx, number int, set string, values ...any) error {
	_, err := tx.Exec(ctx, `update takedown_requests set `+set+`, changed_at = now() where number = $1`,
		append([]any{number}, values...)...)
	return wrap("change a takedown request", err)
}

func touchRequest(ctx context.Context, tx pgx.Tx, number int) error {
	_, err := tx.Exec(ctx, `update takedown_requests set changed_at = now() where number = $1`, number)
	return wrap("mark a takedown request as changed", err)
}

func (s *Service) TakeBack(ctx context.Context, number int, key string) error {
	return s.changeOwn(ctx, number, key, func(tx pgx.Tx, one TakedownRequest) error {
		if one.Settled != nil || one.WithdrawnAt != nil {
			return ErrRequestMoved
		}
		return updateRequest(ctx, tx, number, `withdrawn_at = now()`)
	})
}

func (s *Service) Answer(ctx context.Context, number int, key string, sent AnswerRequest) error {
	if err := cleanFields(rule{"words", &sent.Words, 2000, "Write your answer first."}); err != nil {
		return err
	}
	return s.changeOwn(ctx, number, key, func(tx pgx.Tx, one TakedownRequest) error {
		if one.CompleteAt != nil || one.Settled != nil || one.WithdrawnAt != nil {
			return ErrRequestMoved
		}
		if err := updateRequest(ctx, tx, number, `added = $2, complete_at = now()`, sent.Words); err != nil {
			return err
		}
		return tellRequest(ctx, tx, number, "Takedown request answered",
			"Decide by "+onTime(time.Now().Add(timeToAct))+".")
	})
}

func (s *Service) SendCourt(ctx context.Context, number int, key string, sent CourtRequest) error {
	if err := cleanFields(
		rule{"name", &sent.Name, 200, "Enter the court's name."},
		rule{"number", &sent.Number, 100, "Enter the case number."},
	); err != nil {
		return err
	}
	return s.changeOwn(ctx, number, key, func(tx pgx.Tx, _ TakedownRequest) error {
		moved, err := tx.Exec(ctx, `
			update takedown_places set state = 'court', court_name = $3, court_number = $4, court_at = now()
			 where request = $1 and link = $2 and state = 'disputed'
		`, number, sent.Link, sent.Name, sent.Number)
		if err != nil {
			return fmt.Errorf("keep a court case: %w", err)
		}
		if moved.RowsAffected() == 0 {
			return ErrRequestMoved
		}
		if err := touchRequest(ctx, tx, number); err != nil {
			return err
		}
		return tellRequest(ctx, tx, number, "Court case to check", "The work stays down until staff decide.")
	})
}

func (h *Handlers) FindPlace(c *gin.Context) {
	found, err := h.staff.findPlace(c.Request.Context(), h.staff.pool, "linked_works", c.Query("link"))
	if err != nil {
		api.Fail(c, err, "Could not look that link up.")
		return
	}
	if found == nil {
		c.JSON(http.StatusOK, FoundPlace{})
		return
	}
	c.JSON(http.StatusOK, FoundPlace{Place: &found.Place})
}

func (h *Handlers) SendRequest(c *gin.Context) {
	if !api.FromIllarin(c) {
		return
	}
	var sent RequestForm
	if !api.ReadBoundedJSON(c, &sent, formBytes, "That's too long to send.") {
		return
	}
	sent, err := cleanForm(sent)
	if refuseRequest(c, err) {
		return
	}
	ctx := c.Request.Context()
	err = h.limits.Take(ctx, "takedown-connection", api.RequestSource(c), connectionsADay, 24*time.Hour)
	if err == nil {
		err = h.limits.Take(ctx, "takedown-email", strings.ToLower(sent.Email), requestsADay, 24*time.Hour)
	}
	if err != nil {
		limit.Refuse(c, err, "That's as many requests as we take in a day. Write to team@illarin.com if it can't wait.")
		return
	}
	kept, err := h.staff.SendRequest(ctx, sent)
	if refuseRequest(c, err) {
		return
	}
	c.JSON(http.StatusCreated, kept)
}

func (h *Handlers) GetOwnRequest(c *gin.Context) {
	number, ok := api.PathNumber(c, "number")
	if !ok {
		return
	}
	found, err := h.staff.requestForSender(c.Request.Context(), h.staff.pool, number, c.GetHeader(requestKeyHeader))
	if refuseRequest(c, err) {
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) TakeBackRequest(c *gin.Context) {
	h.changeOwn(c, nil, h.staff.TakeBack)
}

func (h *Handlers) AnswerStaff(c *gin.Context) {
	var sent AnswerRequest
	h.changeOwn(c, &sent, func(ctx context.Context, number int, key string) error {
		return h.staff.Answer(ctx, number, key, sent)
	})
}

func (h *Handlers) SendCourtCase(c *gin.Context) {
	var sent CourtRequest
	h.changeOwn(c, &sent, func(ctx context.Context, number int, key string) error {
		return h.staff.SendCourt(ctx, number, key, sent)
	})
}

func (h *Handlers) changeOwn(c *gin.Context, body any, change func(ctx context.Context, number int, key string) error) {
	number, ok := api.PathNumber(c, "number")
	if !ok || !api.FromIllarin(c) {
		return
	}
	key := c.GetHeader(requestKeyHeader)
	if !h.staff.opens(number, key) {
		refuseRequest(c, ErrRequestNotFound)
		return
	}
	if body != nil && !api.ReadBoundedJSON(c, body, formBytes, "That's too long to send.") {
		return
	}
	if !refuseRequest(c, change(c.Request.Context(), number, key)) {
		c.Status(http.StatusNoContent)
	}
}

func refuseRequest(c *gin.Context, err error) bool {
	var field fieldError
	switch {
	case err == nil:
		return false
	case errors.As(err, &field):
		api.RefuseField(c, http.StatusBadRequest, field.field, field.message)
	case errors.Is(err, ErrRequestNotFound):
		api.Refuse(c, http.StatusNotFound, "No such request.")
	case errors.Is(err, ErrRequestMoved):
		api.Refuse(c, http.StatusConflict, "This request has changed. Open it again.")
	default:
		api.Fail(c, err, "Illarin could not do that. Try again.")
	}
	return true
}
