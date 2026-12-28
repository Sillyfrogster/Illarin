package account

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	closingPeriod   = 30 * 24 * time.Hour
	removalInterval = time.Hour
	removalBatch    = 20
)

var (
	ErrStaffAccount = errors.New("a staff account cannot be closed")
	ErrNotClosing   = errors.New("account is not closing")
	ErrAdult        = errors.New("the owner already said they are an adult")
)

// ErasedAt says when an account that is closing goes
func ErasedAt(closingSince time.Time) time.Time { return closingSince.Add(closingPeriod) }

// Close hides everything at once and signs out every device; the account goes after closingPeriod
func (s *Service) Close(ctx context.Context, current api.Account, password string) (time.Time, error) {
	if current.Role != api.RoleUser {
		return time.Time{}, ErrStaffAccount
	}
	if err := s.confirmPassword(ctx, current.ID, password); err != nil {
		return time.Time{}, err
	}
	closes, err := s.close(ctx, current, true)
	if err == nil {
		s.Tell(ctx, current.ID, noticeClosing)
	}
	return closes, err
}

// CloseUnderage stays signed in, so the owner can still download their data
func (s *Service) CloseUnderage(ctx context.Context, current api.Account) error {
	if current.Role != api.RoleUser {
		return ErrStaffAccount
	}
	if current.Adult {
		return ErrAdult
	}
	if _, err := s.close(ctx, current, false); err != nil {
		return err
	}
	s.Tell(ctx, current.ID, noticeUnderage)
	return nil
}

// ConfirmAge also undoes a closing, which an earlier answer may have started
func (s *Service) ConfirmAge(ctx context.Context, userID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin confirming age: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := db.New(tx).SetAdult(ctx, uuidValue(userID)); err != nil {
		return fmt.Errorf("save the age answer: %w", err)
	}
	if err := showWorks(ctx, tx, userID); err != nil && !errors.Is(err, ErrNotClosing) {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit confirming age: %w", err)
	}
	return nil
}

func (s *Service) close(ctx context.Context, current api.Account, signOut bool) (time.Time, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return time.Time{}, fmt.Errorf("begin account closing: %w", err)
	}
	defer tx.Rollback(ctx)
	since, err := hideWorks(ctx, tx, current.ID, time.Now())
	if errors.Is(err, pgx.ErrNoRows) {
		return *current.ClosesAt, nil
	}
	if err != nil {
		return time.Time{}, err
	}
	if signOut {
		if err := db.New(tx).DeleteSessionsForUser(ctx, uuidValue(current.ID)); err != nil {
			return time.Time{}, fmt.Errorf("sign out every device: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return time.Time{}, fmt.Errorf("commit account closing: %w", err)
	}
	return since.Add(closingPeriod), nil
}

// Keep brings back the works that closing hid, and leaves works deleted before it deleted
func (s *Service) Keep(ctx context.Context, userID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin keeping account: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := showWorks(ctx, tx, userID); err != nil {
		return err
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
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return fmt.Errorf("read closed accounts: %w", err)
	}
	var failed error
	for _, id := range ids {
		failed = errors.Join(failed, s.remove(ctx, id, now))
	}
	return failed
}

func (s *Service) remove(ctx context.Context, id uuid.UUID, now time.Time) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin account removal: %w", err)
	}
	defer tx.Rollback(ctx)
	var due bool
	if err := tx.QueryRow(ctx, `
		select exists (select from users where id = $1 and closing_since <= $2 for update)
	`, id, now.Add(-closingPeriod)).Scan(&due); err != nil {
		return fmt.Errorf("lock closed account: %w", err)
	}
	if !due {
		return nil
	}
	if err := Erase(ctx, tx, id); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit account removal: %w", err)
	}
	return nil
}

func Erase(ctx context.Context, tx pgx.Tx, id uuid.UUID) error {
	var handle string
	err := tx.QueryRow(ctx, `select username from users where id = $1 for update`, id).Scan(&handle)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("lock an account to erase: %w", err)
	}
	rows, err := tx.Query(ctx, `select id from works where owner_id = $1`, id)
	if err != nil {
		return fmt.Errorf("list works of a closed account: %w", err)
	}
	works, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return fmt.Errorf("list works of a closed account: %w", err)
	}
	if err := storage.RemoveWorks(ctx, tx, works); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `update works set taken_down_by = null where taken_down_by = $1`, id); err != nil {
		return fmt.Errorf("let go of what a closed account took down: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from posts where author_id = $1`, id); err != nil {
		return fmt.Errorf("remove the posts of a closed account: %w", err)
	}
	if err := db.New(tx).InsertRetiredHandle(ctx, handle); err != nil {
		return fmt.Errorf("retire handle: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from users where id = $1`, id); err != nil {
		return fmt.Errorf("remove closed account: %w", err)
	}
	return removal.Record(ctx, tx, removal.Removal{ID: id, Kind: removal.Account, State: removal.Erased})
}
