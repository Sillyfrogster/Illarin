package account

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	closingPeriod   = 30 * 24 * time.Hour
	removalInterval = time.Hour
	removalBatch    = 20
)

var (
	ErrStaffAccount = errors.New("a staff account cannot be closed")
	ErrNotClosing   = errors.New("account is not closing")
)

// Close hides everything at once and signs out every device; the account goes after closingPeriod
func (s *Service) Close(ctx context.Context, current api.Account, password string) (time.Time, error) {
	if current.Role != api.RoleUser {
		return time.Time{}, ErrStaffAccount
	}
	if err := s.confirmPassword(ctx, current.ID, password); err != nil {
		return time.Time{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return time.Time{}, fmt.Errorf("begin account closing: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	id := uuidValue(current.ID)
	since, err := queries.CloseAccount(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return *current.ClosesAt, nil
	}
	if err != nil {
		return time.Time{}, fmt.Errorf("close account: %w", err)
	}
	closes := since.Time.Add(closingPeriod)
	if err := queries.HideWorksOfClosingAccount(ctx, db.HideWorksOfClosingAccountParams{
		OwnerID: id, DeletedAt: since, RecoverableUntil: timestamptz(closes),
	}); err != nil {
		return time.Time{}, fmt.Errorf("hide works: %w", err)
	}
	if err := queries.DeleteSessionsForUser(ctx, id); err != nil {
		return time.Time{}, fmt.Errorf("sign out every device: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return time.Time{}, fmt.Errorf("commit account closing: %w", err)
	}
	s.tell(ctx, current.ID, noticeClosing)
	return closes, nil
}

// Keep brings back the works that closing hid, and leaves works deleted before it deleted
func (s *Service) Keep(ctx context.Context, userID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin keeping account: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	since, err := queries.KeepAccount(ctx, uuidValue(userID))
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotClosing
	}
	if err != nil {
		return fmt.Errorf("keep account: %w", err)
	}
	if err := queries.RestoreWorksOfKeptAccount(ctx, db.RestoreWorksOfKeptAccountParams{
		OwnerID: uuidValue(userID), DeletedAt: since,
	}); err != nil {
		return fmt.Errorf("restore works: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit keeping account: %w", err)
	}
	return nil
}

func (s *Service) RunRemoval(ctx context.Context, report func(error)) {
	ticker := time.NewTicker(removalInterval)
	defer ticker.Stop()
	for {
		if err := s.RemoveClosed(ctx, time.Now()); err != nil && ctx.Err() == nil {
			report(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) RemoveClosed(ctx context.Context, now time.Time) error {
	rows, err := s.pool.Query(ctx, `
		select id from users where closing_since <= $1 order by closing_since limit $2
	`, now.Add(-closingPeriod), removalBatch)
	if err != nil {
		return fmt.Errorf("list closed accounts: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[pgtype.UUID])
	if err != nil {
		return fmt.Errorf("read closed accounts: %w", err)
	}
	var failed error
	for _, id := range ids {
		failed = errors.Join(failed, s.remove(ctx, id, now))
	}
	return failed
}

func (s *Service) remove(ctx context.Context, id pgtype.UUID, now time.Time) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin account removal: %w", err)
	}
	defer tx.Rollback(ctx)
	var handle string
	err = tx.QueryRow(ctx, `
		select username from users where id = $1 and closing_since <= $2 for update
	`, id, now.Add(-closingPeriod)).Scan(&handle)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("lock closed account: %w", err)
	}
	for _, step := range []string{
		`update works set recoverable_until = least(recoverable_until, now()), published_version_id = null where owner_id = $1`,
		`delete from work_versions version using works work where version.work_id = work.id and work.owner_id = $1`,
		`delete from works where owner_id = $1`,
		`update works set taken_down_by = null where taken_down_by = $1`,
	} {
		if _, err := tx.Exec(ctx, step, id); err != nil {
			return fmt.Errorf("remove works of a closed account: %w", err)
		}
	}
	if err := db.New(tx).InsertRetiredHandle(ctx, handle); err != nil {
		return fmt.Errorf("retire handle: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from users where id = $1`, id); err != nil {
		return fmt.Errorf("remove closed account: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit account removal: %w", err)
	}
	return nil
}
