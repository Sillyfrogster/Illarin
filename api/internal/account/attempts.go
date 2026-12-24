package account

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/jackc/pgx/v5"
)

const (
	freeFailures = 5
	firstWait    = 30 * time.Second
	longestWait  = 5 * time.Minute
)

type WaitError struct{ After time.Duration }

func (e WaitError) Error() string { return "too many wrong attempts" }

func waitAfter(failures int32) time.Duration {
	if failures < freeFailures {
		return 0
	}
	return min(firstWait<<min(failures-freeFailures, 10), longestWait)
}

func failureKey(kind, value string) []byte {
	hash := sha256.Sum256([]byte(kind + "\x00" + value))
	return hash[:]
}

func (s *Service) checkWait(ctx context.Context, key []byte) error {
	row, err := db.New(s.pool).SignInFailures(ctx, key)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read sign-in failures: %w", err)
	}
	if left := time.Until(row.FailedAt.Time.Add(waitAfter(row.Failures))); left > 0 {
		return WaitError{After: left}
	}
	return nil
}

// countFailure answers refusal, or the wait when this attempt was one too many
func (s *Service) countFailure(ctx context.Context, key []byte, refusal error) error {
	queries := db.New(s.pool)
	if err := queries.DeleteOldSignInFailures(ctx); err != nil {
		return fmt.Errorf("clear old sign-in failures: %w", err)
	}
	failures, err := queries.AddSignInFailure(ctx, key)
	if err != nil {
		return fmt.Errorf("count sign-in failure: %w", err)
	}
	if wait := waitAfter(failures); wait > 0 {
		return WaitError{After: wait}
	}
	return refusal
}

func (s *Service) clearFailures(ctx context.Context, key []byte) error {
	if err := db.New(s.pool).ClearSignInFailures(ctx, key); err != nil {
		return fmt.Errorf("clear sign-in failures: %w", err)
	}
	return nil
}

// a browser that signed in before is counted apart, so a stranger's guesses never make the owner wait
func (s *Service) passwordKey(email, known string) []byte {
	if s.remembers(known, email) {
		return failureKey("known browser", email)
	}
	return failureKey("password", email)
}

// RememberBrowser makes the value a browser keeps to show this email has signed in on it
func (s *Service) RememberBrowser(email string) string {
	sealed, err := s.sealing.Seal([]byte("browser\x00" + email))
	if err != nil {
		return ""
	}
	return base64.RawURLEncoding.EncodeToString(sealed)
}

func (s *Service) remembers(known, email string) bool {
	sealed, err := base64.RawURLEncoding.DecodeString(known)
	if err != nil {
		return false
	}
	plain, err := s.sealing.Open(sealed)
	return err == nil && string(plain) == "browser\x00"+email
}
