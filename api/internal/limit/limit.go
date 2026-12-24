// Package limit counts what one account, app or address does and stops it for a while past a limit
package limit

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	cleanEvery = time.Hour
	quietDay   = 24 * time.Hour
)

// Reached says how long to wait before trying again
type Reached struct {
	After time.Duration
}

func (r *Reached) Error() string { return "a limit was reached" }

// Seconds rounds up, so that nobody is told to come back too early
func (r *Reached) Seconds() int { return int((r.After + time.Second - 1) / time.Second) }

type Service struct {
	pool *pgxpool.Pool
	key  []byte
}

func NewService(pool *pgxpool.Pool, key []byte) *Service {
	return &Service{pool: pool, key: append([]byte(nil), key...)}
}

func (s *Service) digest(action, source string) []byte {
	mac := hmac.New(sha256.New, s.key)
	mac.Write([]byte("rate:" + action))
	mac.Write([]byte{0})
	mac.Write([]byte(source))
	return mac.Sum(nil)
}

// Take counts one more action by a source and answers Reached once it is over the most in a window
func (s *Service) Take(ctx context.Context, action, source string, most int, window time.Duration) error {
	if source == "" {
		source = "unknown"
	}
	var count int
	var started time.Time
	if err := s.pool.QueryRow(ctx, `
		insert into limit_counts as held (key_hash, action, attempts, window_start) values ($1, $2, 1, now())
		on conflict (key_hash, action) do update
		   set attempts = case when held.window_start > $3 then held.attempts + 1 else 1 end,
		       window_start = case when held.window_start > $3 then held.window_start else now() end
		returning attempts, window_start
	`, s.digest(action, source), action, time.Now().Add(-window)).Scan(&count, &started); err != nil {
		return fmt.Errorf("count towards a limit: %w", err)
	}
	if count <= most {
		return nil
	}
	return &Reached{After: max(time.Until(started.Add(window)), time.Second)}
}

// Count answers how many actions a source has taken in the current window
func (s *Service) Count(ctx context.Context, action, source string, window time.Duration) (int, error) {
	var count int
	if err := s.pool.QueryRow(ctx, `
		select coalesce(max(attempts), 0) from limit_counts where key_hash = $1 and action = $2 and window_start > $3
	`, s.digest(action, source), action, time.Now().Add(-window)).Scan(&count); err != nil {
		return 0, fmt.Errorf("read a limit: %w", err)
	}
	return count, nil
}

// TakeFor limits an account, doubling its wait each time it goes over again within a day
func (s *Service) TakeFor(ctx context.Context, user uuid.UUID, rule Rule) error {
	var waiting time.Time
	err := s.pool.QueryRow(ctx, `
		select until from limit_waits where user_id = $1 and action = $2 and until > now()
	`, user, rule.Action).Scan(&waiting)
	if err == nil {
		return &Reached{After: max(time.Until(waiting), time.Second)}
	}
	if err != pgx.ErrNoRows {
		return fmt.Errorf("read an account's wait: %w", err)
	}
	over := s.Take(ctx, rule.Action, user.String(), rule.Most, rule.Window)
	reached, isOver := over.(*Reached)
	if !isOver {
		return over
	}
	if err := s.pool.QueryRow(ctx, `
		insert into limit_waits as held (user_id, action, until) values ($1, $2, now() + make_interval(secs => $3))
		on conflict (user_id, action) do update set
		   hits = case when held.until > now() then held.hits
		               when held.until > now() - interval '1 day' then held.hits + 1 else 1 end,
		   until = case when held.until > now() then held.until
		                when held.until > now() - interval '1 day'
		                then now() + make_interval(secs => least($4 * power(2, least(held.hits, 20)), 86400))
		                else excluded.until end
		returning until
	`, user, rule.Action, reached.After.Seconds(), rule.Window.Seconds()).Scan(&waiting); err != nil {
		return fmt.Errorf("keep an account's wait: %w", err)
	}
	return &Reached{After: max(time.Until(waiting), time.Second)}
}

// Run clears counts and waits a day after they end, until the context ends
func (s *Service) Run(ctx context.Context, onError func(error)) {
	ticker := time.NewTicker(cleanEvery)
	defer ticker.Stop()
	for {
		if err := s.Clean(ctx, time.Now()); err != nil && ctx.Err() == nil {
			onError(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) Clean(ctx context.Context, now time.Time) error {
	for _, step := range []string{
		`delete from limit_counts where window_start < $1`,
		`delete from limit_waits where until < $1`,
	} {
		if _, err := s.pool.Exec(ctx, step, now.Add(-quietDay)); err != nil {
			return fmt.Errorf("clear old limits: %w", err)
		}
	}
	return nil
}
