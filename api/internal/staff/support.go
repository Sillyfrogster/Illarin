package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrAlwaysGiven = errors.New("the account has support until it is ended")
	ErrNotGiven    = errors.New("the account has no given support to end")
	ErrLeaving     = errors.New("the account is being deleted")
)

// 0 lasts until the owner ends it
var givenMonths = []int{0, 1, 3, 6, 12}

const (
	utcToday   = `(now() at time zone 'utc')::date`
	stillGiven = `(ends_on is null or ends_on > ` + utcToday + `)`
	stillPays  = `(payer.standing <> 'stopped' or exists (select from paid_months where patreon_id = payer.id
		and begins <= ` + utcToday + ` and ends > ` + utcToday + `))`
)

func (s *Service) Support(ctx context.Context) (SupportList, error) {
	rows, err := s.pool.Query(ctx, `
		select person.username, coalesce(profile.display_name, ''), avatar.id, one.months, one.paid, one.given,
		       coalesce((select ends_on::text from given_support where user_id = person.id and `+stillGiven+`), ''), one.named,
		       coalesce(held.closed, false), held.closed is false
		  from supporters one
		  join users person on person.id = one.user_id
		  left join public_profiles profile on profile.user_id = person.id
		  left join profile_media avatar on avatar.id = profile.avatar_media_id and avatar.blob_id is not null
		  left join active_locks held on held.user_id = person.id
		 order by one.paid or one.given desc, one.months desc, person.username
	`)
	if err != nil {
		return SupportList{}, fmt.Errorf("list who supports: %w", err)
	}
	people, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (SupportedPerson, error) {
		var one SupportedPerson
		var avatar *uuid.UUID
		err := row.Scan(&one.Handle, &one.DisplayName, &avatar, &one.Months, &one.Paid, &one.Given, &one.Until, &one.Named, &one.Closed, &one.Suspended)
		if avatar != nil {
			one.AvatarURL = account.PictureURL(account.Avatar, *avatar, media.ImageSizeVersion)
		}
		return one, err
	})
	if err != nil {
		return SupportList{}, fmt.Errorf("list who supports: %w", err)
	}
	list := SupportList{People: people}
	err = s.pool.QueryRow(ctx, `select read_at from patreon_page`).Scan(&list.PatreonReadAt)
	list.PatreonPage = err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return SupportList{}, fmt.Errorf("read the Patreon page: %w", err)
	}
	return list, nil
}

func (s *Service) GiveSupport(ctx context.Context, owner api.Account, handle, rawReason string, months int) error {
	return s.changeSupport(ctx, handle, rawReason, func(tx pgx.Tx, subject uuid.UUID, reason string) (deed, error) {
		var leaving, given, always, named bool
		if err := tx.QueryRow(ctx, `
			select closing_since is not null, exists (select from given_support where user_id = $1 and `+stillGiven+`),
			       exists (select from given_support where user_id = $1 and ends_on is null), named_as_supporter
			  from users where id = $1
		`, subject).Scan(&leaving, &given, &always, &named); err != nil {
			return deed{}, fmt.Errorf("read given support: %w", err)
		}
		switch {
		case leaving:
			return deed{}, ErrLeaving
		case always:
			return deed{}, ErrAlwaysGiven
		}
		change := `insert into given_support (user_id, starts_on, ends_on)
			values ($1, ` + utcToday + `, (` + utcToday + ` + make_interval(months => nullif($2, 0)))::date) returning ends_on`
		if given {
			change = `update given_support set ends_on = (ends_on + make_interval(months => nullif($2, 0)))::date
				where user_id = $1 and ` + stillGiven + ` returning ends_on`
		}
		done := deed{actor: owner.ID, action: ActionGiveSupport, reason: reason}
		if err := tx.QueryRow(ctx, change, subject, months).Scan(&done.until); err != nil {
			return deed{}, fmt.Errorf("give support: %w", err)
		}
		if err := notify.Record(ctx, tx, notify.Event{
			Type: notify.SupportGiven, Account: &subject, Words: notify.Words{Until: done.until, Named: named},
		}); err != nil {
			return deed{}, err
		}
		return done, nil
	})
}

func (s *Service) EndSupport(ctx context.Context, owner api.Account, handle, rawReason string) error {
	return s.changeSupport(ctx, handle, rawReason, func(tx pgx.Tx, subject uuid.UUID, reason string) (deed, error) {
		ended, err := tx.Exec(ctx, `update given_support set ends_on = `+utcToday+` where user_id = $1 and `+stillGiven, subject)
		if err != nil {
			return deed{}, fmt.Errorf("end given support: %w", err)
		}
		if ended.RowsAffected() == 0 {
			return deed{}, ErrNotGiven
		}
		return deed{actor: owner.ID, action: ActionEndSupport, reason: reason}, nil
	})
}

func (s *Service) changeSupport(
	ctx context.Context, handle, rawReason string, change func(tx pgx.Tx, subject uuid.UUID, reason string) (deed, error),
) error {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin changing given support: %w", err)
	}
	defer tx.Rollback(ctx)
	subject, err := lockAccountByHandle(ctx, tx, handle)
	if err != nil {
		return err
	}
	done, err := change(tx, subject, reason)
	if err != nil {
		return err
	}
	done.account = &subject
	if err := record(ctx, tx, done); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit changing given support: %w", err)
	}
	return nil
}

func (h *Handlers) GetSupport(c *gin.Context) {
	if _, ok := api.Owner(c, "see who supports Illarin"); !ok {
		return
	}
	found, err := h.staff.Support(c.Request.Context())
	if err != nil {
		api.Fail(c, err, "The supporters didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) GiveSupport(c *gin.Context) {
	owner, ok := api.Owner(c, "give support")
	if !ok {
		return
	}
	var request GiveSupportRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil || !slices.Contains(givenMonths, request.Months) {
		api.Refuse(c, http.StatusBadRequest, "Give 1, 3, 6 or 12 months, or support until you end it.")
		return
	}
	answerSupport(c, h.staff.GiveSupport(c.Request.Context(), owner, c.Param("handle"), request.Reason, request.Months))
}

func (h *Handlers) EndSupport(c *gin.Context) {
	owner, ok := api.Owner(c, "end given support")
	if !ok {
		return
	}
	var request EndSupportRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the note as JSON.")
		return
	}
	answerSupport(c, h.staff.EndSupport(c.Request.Context(), owner, c.Param("handle"), request.Reason))
}

func answerSupport(c *gin.Context, err error) {
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.Is(err, ErrInvalidReason):
		api.RefuseField(c, http.StatusBadRequest, "reason", "Write a note of up to 500 characters.")
	case errors.Is(err, ErrProfileNotFound):
		api.Refuse(c, http.StatusNotFound, "Nobody has that handle.")
	case errors.Is(err, ErrLeaving):
		api.Refuse(c, http.StatusConflict, "Their account is being deleted.")
	case errors.Is(err, ErrAlwaysGiven):
		api.Refuse(c, http.StatusConflict, "They have support until you end it.")
	case errors.Is(err, ErrNotGiven):
		api.Refuse(c, http.StatusConflict, "They have no support from you. Paid support is ended on Patreon.")
	default:
		api.Fail(c, err, "Their support didn't change. Try again.")
	}
}

func (h *Handlers) tellOwnerIfPaying(c *gin.Context, closed uuid.UUID) {
	var owner uuid.UUID
	var handle string
	err := h.staff.pool.QueryRow(c.Request.Context(), `
		select owner.id, person.username from users person join users owner on owner.is_owner
		 where person.id = $1 and exists (
			select from patreon_accounts payer where payer.user_id = person.id and `+stillPays+`)
	`, closed).Scan(&owner, &handle)
	if errors.Is(err, pgx.ErrNoRows) {
		return
	}
	if err != nil {
		api.Noted(c, err, "The owner wasn't told that a closed account still pays.")
		return
	}
	h.accounts.Tell(c.Request.Context(), owner, account.Notice{
		Subject: handle + " still pays for Illarin",
		Line:    "Staff closed their account. End or refund their support on Patreon.",
		Action:  "Open Support", Path: "/staff/support",
	})
}
