package connect

import (
	"context"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/jackc/pgx/v5/pgtype"
)

func (s *Sends) RunCleanup(ctx context.Context, onError func(error)) {
	ticker := time.NewTicker(s.settings.CleanupInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if _, err := s.Cleanup(ctx); err != nil && ctx.Err() == nil && onError != nil {
				onError(err)
			}
		}
	}
}

func (s *Sends) Cleanup(ctx context.Context) (int64, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return 0, fmt.Errorf("begin cleaning up expired sends: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	expired, err := queries.DeleteExpiredSends(ctx, sendCleanupBatch)
	if err != nil {
		return 0, fmt.Errorf("clean up expired sends: %w", err)
	}
	for _, send := range expired {
		if !send.Undelivered {
			continue
		}
		if err := s.tellFailed(ctx, tx, FailedDelivery{
			UserID: send.UserID.Bytes, ConnectedAppID: send.AppID.Bytes, AppName: send.AppName,
			WorkID: send.WorkID.Bytes, Reason: ReasonExpired,
		}); err != nil {
			return 0, err
		}
	}
	if _, err := revokeUnseen(ctx, queries, idleLinkLifetime, pgtype.UUID{}); err != nil {
		return 0, err
	}
	if err := queries.DeleteOldAppTokenPairs(ctx, timestamptz(time.Now().Add(-retiredTokenLifetime))); err != nil {
		return 0, fmt.Errorf("clean up replaced tokens: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("commit cleaning up expired sends: %w", err)
	}
	return int64(len(expired)), nil
}

const sendCleanupBatch = 200
