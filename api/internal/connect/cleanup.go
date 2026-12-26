package connect

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
)

func (s *Sends) RunCleanup(ctx context.Context, onError func(error)) {
	ticker := time.NewTicker(s.settings.CleanupInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			_, err := s.Cleanup(ctx)
			err = errors.Join(err, s.apps.EndIdleLinks(ctx))
			if err != nil && ctx.Err() == nil && onError != nil {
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
	expired, err := db.New(tx).DeleteExpiredSends(ctx, sendCleanupBatch)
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
	if err := tx.Commit(ctx); err != nil {
		return 0, fmt.Errorf("commit cleaning up expired sends: %w", err)
	}
	return int64(len(expired)), nil
}

const sendCleanupBatch = 200
