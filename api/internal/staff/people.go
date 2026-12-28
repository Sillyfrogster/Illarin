package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	peoplePage = 50
	// going over a limit once or twice happens to busy creators
	keepsHitting = `exists (select from limit_waits over
		where over.user_id = person.id and over.hits >= 3 and over.until > now() - interval '1 day')`
)

var ErrOwnTwoStep = errors.New("staff turn off their own two-step sign-in in settings")

var peopleOrders = map[string]string{
	"":        "person.created_at desc, person.username",
	"joined":  "person.created_at, person.username",
	"-joined": "person.created_at desc, person.username",
	"handle":  "person.username",
	"-handle": "person.username desc",
	"works":   "works, person.username", "-works": "works desc, person.username",
	"reports": "reports, person.username", "-reports": "reports desc, person.username",
}

const personColumns = `
	select person.id, person.username, coalesce(profile.display_name, ''), avatar.id, person.role, person.is_owner, person.created_at,
	       person.two_step_since is not null, person.email, person.closing_since,
	       restricted.reason, restricted.restricted_at, coalesce(restrictor.username, ''),
	       held.closed, held.reason, held.locked_at, coalesce(locker.username, ''), held.until,
	       (select count(*) from works where owner_id = person.id and lifecycle = 'published' and deleted_at is null)::int as works,
	       (select count(*) from reports join cases on cases.id = reports.case_id where cases.account_id = person.id)::int as reports,
	       coalesce((select jsonb_agg(jsonb_build_object('action', action, 'times', hits) order by hits desc, action)
	                   from limit_waits where user_id = person.id and until > now() - interval '1 day'), '[]')
	  from users person
	  left join public_profiles profile on profile.user_id = person.id
	  left join profile_media avatar on avatar.id = profile.avatar_media_id and avatar.blob_id is not null
	  left join restricted_profiles restricted on restricted.user_id = person.id
	  left join users restrictor on restrictor.id = restricted.restricted_by
	  left join active_locks held on held.user_id = person.id
	  left join users locker on locker.id = held.locked_by`

// only admins see or search email addresses
func scanPerson(row pgx.CollectableRow, admin bool) (Person, error) {
	var person Person
	var avatar *uuid.UUID
	var email, reason *string
	var closing, restrictedAt *time.Time
	var restrictedBy string
	var closed *bool
	var lockReason *string
	var lockedAt *time.Time
	var held LockDetails
	if err := row.Scan(&person.ID, &person.Handle, &person.DisplayName, &avatar, &person.Role, &person.Owner, &person.JoinedAt,
		&person.TwoStep, &email, &closing, &reason, &restrictedAt, &restrictedBy,
		&closed, &lockReason, &lockedAt, &held.By, &held.Until, &person.Works, &person.Reports, &person.Limits); err != nil {
		return Person{}, err
	}
	if avatar != nil {
		person.AvatarURL = account.PictureURL(account.Avatar, *avatar, media.ImageSizeVersion)
	}
	if admin && email != nil {
		person.Email = *email
	}
	if closed != nil {
		held.Reason, held.At = *lockReason, *lockedAt
		if *closed {
			erased := account.ErasedAt(*closing)
			held.Until, person.Closed = &erased, &held
		} else {
			person.Suspended = &held
		}
	}
	person.Closing = closing != nil && person.Closed == nil
	if reason != nil {
		person.Restricted = &RestrictedProfile{Reason: *reason, RestrictedAt: *restrictedAt}
		if restrictedBy != "" {
			person.Restricted.RestrictedBy = &restrictedBy
		}
	}
	return person, nil
}

type PeopleSearch struct {
	Find  string
	Show  string
	Order string
	Skip  int
	Admin bool
}

func (s *Service) People(ctx context.Context, search PeopleSearch) (People, error) {
	order, known := peopleOrders[search.Order]
	if !known {
		order = peopleOrders[""]
	}
	find := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(search.Find)), "@")
	const matches = `
		($1 = '' or strpos(person.username, $1) > 0 or strpos(lower(coalesce(profile.display_name, '')), $1) > 0
		  or ($2 and strpos(coalesce(person.email, ''), $1) > 0))`
	var found People
	if err := s.pool.QueryRow(ctx, `
		select count(*)::int, count(restricted.user_id)::int,
		       (count(person.closing_since) filter (where held.closed is not true))::int,
		       (count(*) filter (where not held.closed))::int, (count(*) filter (where held.closed))::int,
		       (count(*) filter (where `+keepsHitting+`))::int
		  from users person
		  left join public_profiles profile on profile.user_id = person.id
		  left join restricted_profiles restricted on restricted.user_id = person.id
		  left join active_locks held on held.user_id = person.id
		 where `+matches, find, search.Admin).Scan(&found.Everyone, &found.Restricted, &found.Closing, &found.Suspended, &found.Closed, &found.Limited); err != nil {
		return People{}, fmt.Errorf("count people: %w", err)
	}
	rows, err := s.pool.Query(ctx, personColumns+` where `+matches+`
		   and ($3 <> 'restricted' or restricted.user_id is not null)
		   and ($3 <> 'closing' or (person.closing_since is not null and held.closed is not true))
		   and ($3 <> 'suspended' or not held.closed)
		   and ($3 <> 'closed' or held.closed)
		   and ($3 <> 'limited' or `+keepsHitting+`)
		 order by `+order+` limit $4 offset $5
	`, find, search.Admin, search.Show, peoplePage+1, search.Skip)
	if err != nil {
		return People{}, fmt.Errorf("list people: %w", err)
	}
	found.People, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Person, error) {
		return scanPerson(row, search.Admin)
	})
	if err != nil {
		return People{}, fmt.Errorf("list people: %w", err)
	}
	if len(found.People) > peoplePage {
		found.People = found.People[:peoplePage]
		found.More = true
	}
	return found, nil
}

func (s *Service) Person(ctx context.Context, reader api.Account, handle string) (PersonDetails, error) {
	rows, err := s.pool.Query(ctx, personColumns+` where person.username = $1`, handle)
	if err != nil {
		return PersonDetails{}, fmt.Errorf("read a person: %w", err)
	}
	person, err := pgx.CollectExactlyOneRow(rows, func(row pgx.CollectableRow) (Person, error) {
		return scanPerson(row, reader.Role == api.RoleAdmin)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return PersonDetails{}, ErrProfileNotFound
	}
	if err != nil {
		return PersonDetails{}, fmt.Errorf("read a person: %w", err)
	}
	past, err := s.Record(ctx, reader, RecordSearch{Account: &person.ID})
	if err != nil {
		return PersonDetails{}, err
	}
	return PersonDetails{Person: person, Record: past.Entries}, nil
}

// TurnOffTwoStep lets someone who lost their phone and their codes sign in with their password alone
func (s *Service) TurnOffTwoStep(ctx context.Context, admin api.Account, handle, rawReason string) (uuid.UUID, error) {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return uuid.Nil, err
	}
	if handle == admin.Handle {
		return uuid.Nil, ErrOwnTwoStep
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("begin turning off two-step sign-in: %w", err)
	}
	defer tx.Rollback(ctx)
	subject, err := lockAccountByHandle(ctx, tx, handle)
	if err != nil {
		return uuid.Nil, err
	}
	queries := db.New(tx)
	owner, err := queries.TwoStepForUser(ctx, uuidToPgtype(subject))
	if err != nil {
		return uuid.Nil, fmt.Errorf("read two-step sign-in: %w", err)
	}
	if !owner.TwoStepSince.Valid {
		return uuid.Nil, account.ErrTwoStepOff
	}
	if err := account.RemoveTwoStep(ctx, queries, subject); err != nil {
		return uuid.Nil, err
	}
	if err := record(ctx, tx, deed{actor: admin.ID, action: ActionTurnOffTwoStep, caseSubject: caseSubject{account: &subject}, reason: reason}); err != nil {
		return uuid.Nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("commit turning off two-step sign-in: %w", err)
	}
	return subject, nil
}

func (h *Handlers) GetPeople(c *gin.Context) {
	reader, ok := api.Staff(c, "look up people")
	if !ok {
		return
	}
	skip, ok := skipped(c)
	if !ok {
		return
	}
	found, err := h.staff.People(c.Request.Context(), PeopleSearch{
		Find: c.Query("find"), Show: c.Query("show"), Order: c.Query("order"),
		Skip: skip, Admin: reader.Role == api.RoleAdmin,
	})
	if err != nil {
		api.Fail(c, err, "The accounts didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) GetPerson(c *gin.Context) {
	reader, ok := api.Staff(c, "look up people")
	if !ok {
		return
	}
	found, err := h.staff.Person(c.Request.Context(), reader, c.Param("handle"))
	if errors.Is(err, ErrProfileNotFound) {
		api.Refuse(c, http.StatusNotFound, "Nobody has that handle.")
		return
	}
	if err != nil {
		api.Fail(c, err, "That account didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) TurnOffTwoStep(c *gin.Context) {
	admin, ok := api.Admin(c, "turn off someone's two-step sign-in")
	if !ok {
		return
	}
	var request TurnOffTwoStepRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Say how you checked who they are.")
		return
	}
	subject, err := h.staff.TurnOffTwoStep(c.Request.Context(), admin, c.Param("handle"), request.Reason)
	switch {
	case errors.Is(err, ErrInvalidReason):
		api.RefuseField(c, http.StatusBadRequest, "reason", reasonNeeded)
	case errors.Is(err, ErrOwnTwoStep):
		api.Refuse(c, http.StatusConflict, "Turn off your own two-step sign-in in settings.")
	case errors.Is(err, ErrProfileNotFound):
		api.Refuse(c, http.StatusNotFound, "Nobody has that handle.")
	case errors.Is(err, account.ErrTwoStepOff):
		api.Refuse(c, http.StatusConflict, "Two-step sign-in is already off for them.")
	case err != nil:
		api.Fail(c, err, "Two-step sign-in is still on. Try again.")
	default:
		h.accounts.TellStaffTurnedOffTwoStep(c.Request.Context(), subject)
		c.Status(http.StatusNoContent)
	}
}
