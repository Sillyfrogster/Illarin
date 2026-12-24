// Package failure keeps what broke and why for 30 days, so an admin can look a visitor's code up
package failure

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	keptDays     = 30
	repeats      = 10
	codeLength   = 6
	codeAlphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
	saveWithin   = 3 * time.Second
	cleanEvery   = time.Hour
	listed       = 100
	siteAlert    = "site pages"
)

var ErrNotFound = errors.New("no such failure")

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

// Note records a failure and answers its code, or nothing when it could only be logged
func (s *Service) Note(ctx context.Context, one api.Failure) string {
	why := "No reason was given."
	if one.Err != nil {
		why = clean(one.Err.Error())
	}
	return s.keep(ctx, failure{what: one.What, place: one.Place, page: pagePath(one.Page), why: why}, newCode())
}

// Job answers a reporter for a background job, which records at most one failure a minute
func (s *Service) Job(what string) func(error) {
	var held sync.Mutex
	var last time.Time
	return func(err error) {
		held.Lock()
		recent := time.Since(last) < time.Minute
		if !recent {
			last = time.Now()
		}
		held.Unlock()
		if recent {
			return
		}
		s.Note(context.Background(), api.Failure{What: what, Place: "Background job", Err: err})
	}
}

type failure struct {
	what, place, page, why string
	onSite                 bool
}

func (f failure) key() []byte {
	same := sha256.Sum256([]byte(strings.Join([]string{f.what, f.place, numbers.ReplaceAllString(f.why, "#")}, "\x00")))
	return same[:]
}

func (s *Service) keep(ctx context.Context, one failure, code string) string {
	ctx, cancel := context.WithTimeout(ctx, saveWithin)
	defer cancel()
	log.Printf("failure %s: %s: %s", code, one.place, one.why)
	if err := s.save(ctx, one, code); err != nil {
		log.Printf("failure %s was not kept: %s", code, clean(err.Error()))
		return ""
	}
	return code
}

func (s *Service) save(ctx context.Context, one failure, code string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin keeping a failure: %w", err)
	}
	defer tx.Rollback(ctx)
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `
		insert into failures (key, what, place, page, why, on_site) values ($1, $2, $3, $4, $5, $6)
		on conflict (key) do update set last_at = now(), fixed_at = null, page = excluded.page
		returning id
	`, one.key(), one.what, one.place, one.page, one.why, one.onSite).Scan(&id); err != nil {
		return fmt.Errorf("keep a failure: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		insert into failure_codes (code, failure_id) values ($1, $2)
	`, code, id); err != nil {
		return fmt.Errorf("keep a failure's code: %w", err)
	}
	if err := tellIfRepeating(ctx, tx, one, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func newCode() string {
	raw := make([]byte, codeLength)
	rand.Read(raw)
	for i, one := range raw {
		raw[i] = codeAlphabet[int(one)%len(codeAlphabet)]
	}
	return string(raw)
}

// Run drops failures after 30 days until the context ends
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
	since := now.AddDate(0, 0, -keptDays)
	if _, err := s.pool.Exec(ctx, `delete from failure_codes where at < $1`, since); err != nil {
		return fmt.Errorf("drop old failures: %w", err)
	}
	if _, err := s.pool.Exec(ctx, `delete from failures where last_at < $1`, since); err != nil {
		return fmt.Errorf("drop old failures: %w", err)
	}
	return nil
}

func (s *Service) Today(ctx context.Context) (int, error) {
	var many int
	if err := s.pool.QueryRow(ctx, `
		select count(*)::int from failure_codes code join failures one on one.id = code.failure_id
		 where one.fixed_at is null and code.at > now() - interval '1 day'
	`).Scan(&many); err != nil {
		return 0, fmt.Errorf("count today's failures: %w", err)
	}
	return many, nil
}
