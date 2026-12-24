package staff

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func (s *Service) TakeDown(ctx context.Context, id, actorID uuid.UUID, reason string) error {
	reason = strings.TrimSpace(reason)
	if reason == "" {
		return ErrInvalidTakedownReason
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin taking down a work: %w", err)
	}
	defer tx.Rollback(ctx)
	takenDown, err := db.New(tx).TakeDownWork(ctx, db.TakeDownWorkParams{
		ID:              uuidToPgtype(id),
		TakenDownBy:     uuidToPgtype(actorID),
		TakenDownReason: textToPgtype(reason),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrWorkNotFound
	}
	if err != nil {
		return fmt.Errorf("take down work: %w", err)
	}
	if err := recordWork(ctx, tx, actorID, ActionTakeDown, id, takenDown.OwnerID, takenDown.PublicName, reason); err != nil {
		return err
	}
	if err := tellOwner(ctx, tx, id, takenDown.OwnerID, notify.WorkTakenDown, notify.Words{
		WorkName: takenDown.PublicName, Reason: reason,
	}); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit the takedown: %w", err)
	}
	return nil
}

func (s *Service) LiftTakedown(ctx context.Context, id, actorID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin lifting a takedown: %w", err)
	}
	defer tx.Rollback(ctx)
	cleared, err := db.New(tx).LiftTakedown(ctx, uuidToPgtype(id))
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrWorkNotFound
	}
	if err != nil {
		return fmt.Errorf("lift takedown: %w", err)
	}
	if err := recordWork(ctx, tx, actorID, ActionRestoreWork, id, cleared.OwnerID, cleared.PublicName, ""); err != nil {
		return err
	}
	if err := tellOwner(ctx, tx, id, cleared.OwnerID, notify.WorkRestored, notify.Words{
		WorkName: cleared.PublicName,
	}); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit lifting the takedown: %w", err)
	}
	return nil
}

func recordWork(
	ctx context.Context, tx pgx.Tx, actor uuid.UUID, action Action, work uuid.UUID, owner pgtype.UUID, name, reason string,
) error {
	done := deed{actor: actor, action: action, work: &work, workName: name, reason: reason}
	if owner.Valid {
		id := uuid.UUID(owner.Bytes)
		done.account = &id
	}
	return record(ctx, tx, done)
}

// tellOwner records a staff decision for the work's owner and never names the staff member who made it.
func tellOwner(
	ctx context.Context, tx pgx.Tx, workID uuid.UUID, owner pgtype.UUID,
	noticeType notify.Type, words notify.Words,
) error {
	if !owner.Valid {
		return nil
	}
	account := uuid.UUID(owner.Bytes)
	return notify.Record(ctx, tx, notify.Event{
		Type: noticeType, Account: &account, Work: &workID, Words: words,
	})
}
