package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// decision changes a work and returns its owner and name, or pgx.ErrNoRows when it does not apply
type decision struct {
	action  Action
	outcome Outcome
	notice  notify.Type
	change  func(ctx context.Context, tx pgx.Tx) (pgtype.UUID, string, error)
}

func (s *Service) TakeDown(ctx context.Context, actor api.Account, id uuid.UUID, rawReason string) error {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return err
	}
	return s.decide(ctx, actor, id, reason, decision{
		ActionTakeDown, OutcomeTakenDown, notify.WorkTakenDown,
		func(ctx context.Context, tx pgx.Tx) (pgtype.UUID, string, error) {
			row, err := db.New(tx).TakeDownWork(ctx, db.TakeDownWorkParams{
				ID: uuidToPgtype(id), TakenDownBy: uuidToPgtype(actor.ID), TakenDownReason: textToPgtype(reason),
			})
			if err != nil {
				return row.OwnerID, row.PublicName, err
			}
			return row.OwnerID, row.PublicName, notify.StopDeliveries(ctx, tx, id)
		},
	})
}

func (s *Service) LiftTakedown(ctx context.Context, actor api.Account, id uuid.UUID) error {
	return s.decide(ctx, actor, id, "", decision{
		ActionRestoreWork, OutcomeRestored, notify.WorkRestored,
		func(ctx context.Context, tx pgx.Tx) (pgtype.UUID, string, error) {
			row, err := db.New(tx).LiftTakedown(ctx, uuidToPgtype(id))
			return row.OwnerID, row.PublicName, err
		},
	})
}

func (s *Service) KeepDown(ctx context.Context, actor api.Account, id uuid.UUID, rawReason string) error {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return err
	}
	return s.decide(ctx, actor, id, reason, decision{
		ActionKeepDown, OutcomeKeptDown, notify.WorkKeptDown,
		changeWork(`set takedown_final = true, taken_down_reason = $2
			where id = $1 and takedown_asked_at is not null and not takedown_final`, id, reason),
	})
}

func (s *Service) MarkAdult(ctx context.Context, actor api.Account, id uuid.UUID) error {
	return s.decide(ctx, actor, id, "", decision{
		ActionMarkAdult, OutcomeMarkedAdult, notify.WorkMarkedAdult,
		changeWork(`set adult_by_staff = true where id = $1 and lifecycle = 'published' and not adult_by_staff`, id),
	})
}

func (s *Service) UnmarkAdult(ctx context.Context, actor api.Account, id uuid.UUID) error {
	return s.decide(ctx, actor, id, "", decision{
		ActionUnmarkAdult, "", notify.WorkUnmarkedAdult,
		changeWork(`set adult_by_staff = false where id = $1 and adult_by_staff`, id),
	})
}

func changeWork(change string, values ...any) func(context.Context, pgx.Tx) (pgtype.UUID, string, error) {
	return func(ctx context.Context, tx pgx.Tx) (pgtype.UUID, string, error) {
		var owner pgtype.UUID
		var name string
		err := tx.QueryRow(ctx, `
			with changed as (update works `+change+` returning id, owner_id)
			select changed.owner_id, shown.name from changed join shown_works shown on shown.id = changed.id
		`, values...).Scan(&owner, &name)
		return owner, name, err
	}
}

// decide saves the change, its record, the end of its case and its messages in one transaction
func (s *Service) decide(ctx context.Context, actor api.Account, id uuid.UUID, reason string, made decision) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin a staff decision: %w", err)
	}
	defer tx.Rollback(ctx)
	owner, name, err := made.change(ctx, tx)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrWorkNotFound
	}
	if err != nil {
		return fmt.Errorf("carry out %s: %w", made.action, err)
	}
	var account *uuid.UUID
	if owner.Valid {
		found := uuid.UUID(owner.Bytes)
		account = &found
	}
	if own(actor, account) {
		return ErrOwnWork
	}
	if err := record(ctx, tx, deed{
		actor: actor.ID, action: made.action, account: account, work: &id, workName: name, reason: reason,
	}); err != nil {
		return err
	}
	if made.outcome != "" {
		if err := finish(ctx, tx, actor.ID, account, &id, made.outcome); err != nil {
			return err
		}
	}
	if account != nil {
		if err := notify.Record(ctx, tx, notify.Event{
			Type: made.notice, Account: account, Work: &id, Words: notify.Words{WorkName: name, Reason: reason},
		}); err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit a staff decision: %w", err)
	}
	return nil
}

func own(actor api.Account, subject *uuid.UUID) bool {
	return actor.Role == api.RoleModerator && subject != nil && *subject == actor.ID
}

const takedownPage = 50

func (s *Service) Takedowns(ctx context.Context, show, find string, skip int) (Takedowns, error) {
	var found Takedowns
	if err := s.pool.QueryRow(ctx, `
		select count(*)::int, count(*) filter (where takedown_asked_at is not null and not takedown_final)::int,
		       count(*) filter (where takedown_final)::int
		  from works where taken_down_at is not null
	`).Scan(&found.All, &found.Asked, &found.Final); err != nil {
		return Takedowns{}, fmt.Errorf("count takedowns: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		select `+workColumns+`, work.taken_down_reason, coalesce(actor.username, ''), work.taken_down_at,
		       case when work.takedown_final then 'final' when work.takedown_asked_at is not null then 'asked' else 'open' end,
		       (select id from cases where work_id = work.id and closed_at is null)
		  from shown_works work
		  left join users creator on creator.id = work.owner_id
		  left join users actor on actor.id = work.taken_down_by
		 where work.taken_down_at is not null
		   and ($1 <> 'asked' or (work.takedown_asked_at is not null and not work.takedown_final))
		   and ($1 <> 'final' or work.takedown_final)
		   and ($2 = '' or strpos(lower(concat_ws(' ', work.name, creator.username, actor.username)), lower($2)) > 0)
		 order by work.taken_down_at desc, work.id limit $3 offset $4
	`, show, find, takedownPage+1, skip)
	if err != nil {
		return Takedowns{}, fmt.Errorf("list takedowns: %w", err)
	}
	found.Works, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Takedown, error) {
		var one Takedown
		var work workRow
		err := row.Scan(append(work.into(), &one.Reason, &one.By, &one.At, &one.Step, &one.CaseID)...)
		if shown := work.shown(s); shown != nil {
			one.Work = *shown
		}
		return one, err
	})
	if err != nil {
		return Takedowns{}, fmt.Errorf("list takedowns: %w", err)
	}
	if len(found.Works) > takedownPage {
		found.Works, found.More = found.Works[:takedownPage], true
	}
	return found, nil
}

const workColumns = `work.id, work.name, work.type, work.cover_media_id, coalesce(creator.username, ''),
	work.is_nsfw, work.deleted_at is not null`

type workRow struct {
	id             *uuid.UUID
	name, kind     *string
	cover          *uuid.UUID
	creator        string
	adult, deleted *bool
}

func (w *workRow) into() []any {
	return []any{&w.id, &w.name, &w.kind, &w.cover, &w.creator, &w.adult, &w.deleted}
}

func (w *workRow) shown(s *Service) *CaseWork {
	if w.id == nil {
		return nil
	}
	work := CaseWork{
		ID: *w.id, Name: *w.name, Type: *w.kind, Creator: w.creator,
		Adult: w.adult != nil && *w.adult, Deleted: *w.deleted,
	}
	if w.cover != nil {
		work.Cover = s.works.ImageAddress(*w.cover, "thumb", work.Adult, false)
	}
	return &work
}

func (h *Handlers) TakeDownWork(c *gin.Context) {
	h.decideWithReason(c, "take down works", h.staff.TakeDown)
}

func (h *Handlers) KeepDown(c *gin.Context) {
	h.decideWithReason(c, "keep works down", h.staff.KeepDown)
}

func (h *Handlers) LiftTakedown(c *gin.Context) {
	h.decideAbout(c, "restore works", h.staff.LiftTakedown)
}

func (h *Handlers) MarkAdult(c *gin.Context) {
	h.decideAbout(c, "mark works as adult", h.staff.MarkAdult)
}

func (h *Handlers) UnmarkAdult(c *gin.Context) {
	h.decideAbout(c, "remove an adult mark", h.staff.UnmarkAdult)
}

func (h *Handlers) decideAbout(c *gin.Context, action string, decide func(context.Context, api.Account, uuid.UUID) error) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	actor, ok := api.Staff(c, action)
	if !ok {
		return
	}
	answerDecision(c, decide(c.Request.Context(), actor, id))
}

func (h *Handlers) decideWithReason(
	c *gin.Context, action string, decide func(context.Context, api.Account, uuid.UUID, string) error,
) {
	h.decideAbout(c, action, func(ctx context.Context, actor api.Account, id uuid.UUID) error {
		var request DecisionRequest
		if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
			return ErrInvalidReason
		}
		return decide(ctx, actor, id, request.Reason)
	})
}

func answerDecision(c *gin.Context, err error) {
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.Is(err, ErrInvalidReason):
		api.RefuseField(c, http.StatusBadRequest, "reason", reasonNeeded)
	case errors.Is(err, ErrOwnWork):
		api.Refuse(c, http.StatusForbidden, "Someone else on staff has to decide this one, because it's about you.")
	case errors.Is(err, ErrWorkNotFound), errors.Is(err, ErrCaseNotFound):
		api.Refuse(c, http.StatusNotFound, "Someone may have decided it already. Look at it again.")
	default:
		api.Fail(c, err, "Illarin could not save that. Try again.")
	}
}

func (h *Handlers) GetTakedowns(c *gin.Context) {
	if _, ok := api.Staff(c, "see what was taken down"); !ok {
		return
	}
	skip, ok := skipped(c)
	if !ok {
		return
	}
	found, err := h.staff.Takedowns(c.Request.Context(), c.Query("show"), c.Query("find"), skip)
	if err != nil {
		api.Fail(c, err, "Could not read the takedowns.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func noteAt(by string, at *time.Time, note *string) *CaseNote {
	if at == nil || note == nil {
		return nil
	}
	return &CaseNote{By: by, At: *at, Note: *note}
}
