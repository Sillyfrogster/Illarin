package connect

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const appSaidLimit = 200

type triedSend struct {
	id       pgtype.UUID
	workID   pgtype.UUID
	attempts int32
	unopened int32
}

// an app confirms what it installed on its next check
func (s *Sends) settle(ctx context.Context, app ConnectedApp, report CollectReport) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin settling sends: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	if len(report.Installed) > 0 {
		if err := queries.ConfirmSends(ctx, db.ConfirmSendsParams{
			ConnectedAppID: uuidValue(app.ID), SendIds: uuidValues(report.Installed),
		}); err != nil {
			return fmt.Errorf("confirm sends: %w", err)
		}
	}
	unconfirmed, err := queries.UnconfirmedSends(ctx, uuidValue(app.ID))
	if err != nil {
		return fmt.Errorf("find unconfirmed sends: %w", err)
	}
	for _, row := range unconfirmed {
		tried := triedSend{id: row.ID, workID: row.WorkID, attempts: row.Attempts, unopened: row.Unopened}
		said, reported := report.Failed[row.ID.Bytes]
		if reported || row.Opened {
			err = s.countFailure(ctx, tx, app, tried, said)
		} else {
			err = s.countUnopened(ctx, tx, app, tried)
		}
		if err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit settled sends: %w", err)
	}
	return nil
}

// the wait keeps a failure reported twice from counting twice
func (s *Sends) countFailure(
	ctx context.Context, tx pgx.Tx, app ConnectedApp, tried triedSend, said string,
) error {
	tried.attempts++
	tried.unopened = 0
	if tried.attempts >= int32(s.settings.MaxAttempts) {
		return s.giveUp(ctx, tx, app, tried, ReasonAbandoned, said)
	}
	return s.retry(ctx, tx, tried, s.settings.RetryWait)
}

// an app that never opened the file may have missed the reply
func (s *Sends) countUnopened(ctx context.Context, tx pgx.Tx, app ConnectedApp, tried triedSend) error {
	tried.unopened++
	if tried.unopened >= int32(s.settings.MaxUnopened) {
		return s.giveUp(ctx, tx, app, tried, ReasonAbandoned, "")
	}
	return s.retry(ctx, tx, tried, time.Duration(tried.unopened-1)*s.settings.RetryWait)
}

func (s *Sends) retry(ctx context.Context, tx pgx.Tx, tried triedSend, wait time.Duration) error {
	after := pgtype.Timestamptz{}
	if wait > 0 {
		after = timestamptz(s.now().Add(wait))
	}
	if err := db.New(tx).RetrySend(ctx, db.RetrySendParams{
		TryAfter: after, Attempts: tried.attempts, Unopened: tried.unopened, ID: tried.id,
	}); err != nil {
		return fmt.Errorf("retry a send: %w", err)
	}
	return nil
}

func (s *Sends) giveUp(
	ctx context.Context, tx pgx.Tx, app ConnectedApp, tried triedSend, reason Reason, said string,
) error {
	if err := db.New(tx).FailSend(ctx, db.FailSendParams{
		SettledReason: textValue(string(reason)), AppSaid: textValue(said), ID: tried.id,
	}); err != nil {
		return fmt.Errorf("stop a send: %w", err)
	}
	return s.tellFailed(ctx, tx, FailedDelivery{
		UserID: app.UserID, ConnectedAppID: app.ID, AppName: app.AppName,
		WorkID: tried.workID.Bytes, Reason: reason, AppSaid: said,
	})
}

func StopSends(ctx context.Context, tx pgx.Tx, workID uuid.UUID) ([]FailedDelivery, error) {
	rows, err := db.New(tx).StopSendsOfWork(ctx, uuidValue(workID))
	if err != nil {
		return nil, fmt.Errorf("stop the sends of a work: %w", err)
	}
	stopped := make([]FailedDelivery, 0, len(rows))
	for _, row := range rows {
		stopped = append(stopped, FailedDelivery{
			UserID: row.UserID.Bytes, ConnectedAppID: row.AppID.Bytes, AppName: row.AppName,
			WorkID: workID, Reason: ReasonWithdrawn,
		})
	}
	return stopped, nil
}

func (s *Sends) couldNotPrepare(ctx context.Context, app ConnectedApp, tried triedSend, cause error) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		return s.countFailure(ctx, tx, app, tried, "")
	})
	return errors.Join(fmt.Errorf("prepare work %s to send: %w", uuid.UUID(tried.workID.Bytes), cause), err)
}

func shortReason(said string) string {
	printable := strings.Map(func(r rune) rune {
		if unicode.IsPrint(r) {
			return r
		}
		return ' '
	}, said)
	words := []rune(strings.Join(strings.Fields(printable), " "))
	if len(words) > appSaidLimit {
		words = append(words[:appSaidLimit-1], '…')
	}
	return string(words)
}
