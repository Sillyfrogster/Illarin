package setup

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	leastWorks   = 2
	mostWorks    = 20
	nameLimit    = 80
	wordsLimit   = 5000
	recovery     = page.RecoveryWindow
	cleanupEvery = time.Hour
)

var (
	ErrNotFound     = errors.New("no such setup")
	ErrFull         = errors.New("the setup has as many works as it can hold")
	ErrTooFew       = errors.New("the setup needs a name and two public works")
	ErrFrozen       = errors.New("the setup is taken down")
	ErrWorkNotThere = errors.New("one of the works is not public")
)

type Service struct {
	pool  *pgxpool.Pool
	pages *page.Service
	sends *connect.Sends
	now   func() time.Time
}

func NewService(pool *pgxpool.Pool, pages *page.Service, sends *connect.Sends) *Service {
	return &Service{pool: pool, pages: pages, sends: sends, now: time.Now}
}

func (s *Service) RunCleanup(ctx context.Context, onError func(error)) {
	ticker := time.NewTicker(cleanupEvery)
	defer ticker.Stop()
	for {
		if err := s.EraseDeleted(ctx, s.now()); err != nil && ctx.Err() == nil {
			onError(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) EraseDeleted(ctx context.Context, now time.Time) error {
	if _, err := s.pool.Exec(ctx, `delete from setups where deleted_at <= $1`, now.Add(-recovery)); err != nil {
		return fmt.Errorf("erase deleted setups: %w", err)
	}
	return nil
}

func (s *Service) change(ctx context.Context, maker, id uuid.UUID, edit func(tx pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin changing a setup: %w", err)
	}
	defer tx.Rollback(ctx)
	var frozen bool
	err = tx.QueryRow(ctx, `
		select takedown_final from setups where id = $1 and maker_id = $2 and deleted_at is null for update
	`, id, maker).Scan(&frozen)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("lock a setup: %w", err)
	}
	if frozen {
		return ErrFrozen
	}
	if err := edit(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit a change to a setup: %w", err)
	}
	return nil
}
