package staff

import (
	"context"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/Sillyfrogster/Illarin/api/internal/setup"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// drafts can't be taken down
func changeSetup(change string, values ...any) func(context.Context, pgx.Tx) (pgtype.UUID, string, error) {
	return func(ctx context.Context, tx pgx.Tx) (pgtype.UUID, string, error) {
		var maker pgtype.UUID
		var name string
		err := tx.QueryRow(ctx, `
			with changed as (update setups `+change+` and place <> 'draft' returning id, maker_id)
			select changed.maker_id, page.name from changed join setup_pages page on page.setup_id = changed.id and page.live
		`, values...).Scan(&maker, &name)
		return maker, name, err
	}
}

func (s *Service) TakeDownSetup(ctx context.Context, actor api.Account, id uuid.UUID, rawReason string) error {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return err
	}
	return s.decide(ctx, actor, id, reason, decision{
		setup: true, action: ActionTakeDown, outcome: OutcomeTakenDown, notice: notify.SetupTakenDown,
		change: changeSetup(`set taken_down_at = now(), taken_down_by = $2, taken_down_reason = $3
			where id = $1 and taken_down_at is null and deleted_at is null`, id, actor.ID, reason),
	})
}

func (s *Service) LiftSetupTakedown(ctx context.Context, actor api.Account, id uuid.UUID) error {
	return s.decide(ctx, actor, id, "", decision{
		setup: true, action: ActionRestoreWork, outcome: OutcomeRestored, notice: notify.SetupRestored,
		change: func(ctx context.Context, tx pgx.Tx) (pgtype.UUID, string, error) {
			maker, name, err := changeSetup(`set taken_down_at = null, taken_down_by = null, taken_down_reason = null,
				takedown_asked_at = null, takedown_final = false where id = $1 and taken_down_at is not null`, id)(ctx, tx)
			if err != nil {
				return maker, name, err
			}
			return maker, name, setup.TellCreators(ctx, tx, maker.Bytes, id)
		},
	})
}

func (s *Service) KeepSetupDown(ctx context.Context, actor api.Account, id uuid.UUID, rawReason string) error {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return err
	}
	return s.decide(ctx, actor, id, reason, decision{
		setup: true, action: ActionKeepDown, outcome: OutcomeKeptDown, notice: notify.SetupKeptDown,
		change: changeSetup(`set takedown_final = true, taken_down_reason = $2
			where id = $1 and takedown_asked_at is not null and not takedown_final`, id, reason),
	})
}

func (s *Service) ReportSetup(ctx context.Context, reporter, id uuid.UUID, sent ReportRequest) error {
	sent, err := cleanReport(sent, workReasons)
	if err != nil {
		return err
	}
	return s.keepReport(ctx, reporter, caseSubject{setup: &id}, sent, `
		select maker_id from setups where id = $1 and id in (select id from linked_setups) for update
	`, id)
}

func (s *Service) AskAboutSetup(ctx context.Context, maker, id uuid.UUID, rawNote string) error {
	return s.askAgain(ctx, caseSubject{account: &maker, setup: &id}, rawNote, `
		update setups set takedown_asked_at = now()
		 where id = $1 and maker_id = $2 and deleted_at is null
		   and taken_down_at is not null and takedown_asked_at is null and not takedown_final
	`, id, func(tx pgx.Tx) (waiting bool, err error) {
		if err := tx.QueryRow(ctx, `select setup_has_edits($1)`, id).Scan(&waiting); err != nil {
			return false, fmt.Errorf("compare a setup's pages: %w", err)
		}
		return waiting, nil
	})
}

func (h *Handlers) TakeDownSetup(c *gin.Context) {
	h.decideWithReason(c, "take down setups", h.staff.TakeDownSetup)
}

func (h *Handlers) LiftSetupTakedown(c *gin.Context) {
	h.decideAbout(c, "restore setups", h.staff.LiftSetupTakedown)
}

func (h *Handlers) KeepSetupDown(c *gin.Context) {
	h.decideWithReason(c, "keep setups down", h.staff.KeepSetupDown)
}

func (h *Handlers) AskAboutSetup(c *gin.Context) { h.askAgain(c, h.staff.AskAboutSetup) }

func (h *Handlers) ReportSetup(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	h.report(c, "No such setup.", "You can't report your own setup.", func(reporter uuid.UUID, sent ReportRequest) error {
		return h.staff.ReportSetup(c.Request.Context(), reporter, id, sent)
	})
}
