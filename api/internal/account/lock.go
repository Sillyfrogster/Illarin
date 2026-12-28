package account

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const noticeDay = "January 2, 2006"

// HideClosed starts the 30 days over and stops the email address and Discord from signing up again
func HideClosed(ctx context.Context, tx pgx.Tx, userID uuid.UUID, since time.Time) (time.Time, error) {
	since, err := Hide(ctx, tx, userID, since)
	if err != nil {
		return time.Time{}, err
	}
	hashes, err := signUpHashes(ctx, tx, userID)
	if err != nil {
		return time.Time{}, err
	}
	if _, err := tx.Exec(ctx, `insert into barred_sign_ups (hash) select unnest($1::bytea[]) on conflict do nothing`, hashes); err != nil {
		return time.Time{}, fmt.Errorf("bar signing up again: %w", err)
	}
	return since.Add(closingPeriod), nil
}

// an account that is already closing gets its 30 days again
func Hide(ctx context.Context, tx pgx.Tx, userID uuid.UUID, since time.Time) (time.Time, error) {
	if err := showWorks(ctx, tx, userID); err != nil && !errors.Is(err, ErrNotClosing) {
		return time.Time{}, err
	}
	return hideWorks(ctx, tx, userID, since)
}

// ShowReopened undoes HideClosed
func ShowReopened(ctx context.Context, tx pgx.Tx, userID uuid.UUID) error {
	if err := showWorks(ctx, tx, userID); err != nil {
		return err
	}
	hashes, err := signUpHashes(ctx, tx, userID)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from barred_sign_ups where hash = any($1)`, hashes); err != nil {
		return fmt.Errorf("allow signing up again: %w", err)
	}
	return nil
}

func hideWorks(ctx context.Context, tx pgx.Tx, userID uuid.UUID, from time.Time) (time.Time, error) {
	queries, id := db.New(tx), uuidValue(userID)
	since, err := queries.CloseAccount(ctx, db.CloseAccountParams{ID: id, Since: timestamptz(from)})
	if err != nil {
		return time.Time{}, fmt.Errorf("close account: %w", err)
	}
	if err := queries.HideWorksOfClosingAccount(ctx, db.HideWorksOfClosingAccountParams{
		OwnerID: id, DeletedAt: since, RecoverableUntil: timestamptz(since.Time.Add(closingPeriod)),
	}); err != nil {
		return time.Time{}, fmt.Errorf("hide works: %w", err)
	}
	return since.Time, removal.Record(ctx, tx, removal.Removal{
		ID: userID, Kind: removal.Account, State: removal.Closing, ClosingSince: &since.Time,
	})
}

func showWorks(ctx context.Context, tx pgx.Tx, userID uuid.UUID) error {
	queries, id := db.New(tx), uuidValue(userID)
	since, err := queries.KeepAccount(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotClosing
	}
	if err != nil {
		return fmt.Errorf("keep account: %w", err)
	}
	if err := queries.RestoreWorksOfKeptAccount(ctx, db.RestoreWorksOfKeptAccountParams{OwnerID: id, DeletedAt: since}); err != nil {
		return fmt.Errorf("restore works: %w", err)
	}
	return removal.Record(ctx, tx, removal.Removal{ID: userID, Kind: removal.Account, State: removal.Kept})
}

func emailHash(email string) []byte     { return failureKey("barred-email", email) }
func discordHash(subject string) []byte { return failureKey("barred-discord", subject) }

func signUpHashes(ctx context.Context, tx pgx.Tx, userID uuid.UUID) ([][]byte, error) {
	var email *string
	var subjects []string
	if err := tx.QueryRow(ctx, `
		select case when email_verified_at is not null then email end,
		       array(select subject from oauth_identities where user_id = users.id and provider = 'discord')
		  from users where id = $1
	`, userID).Scan(&email, &subjects); err != nil {
		return nil, fmt.Errorf("read how an account signs in: %w", err)
	}
	hashes := [][]byte{}
	if email != nil {
		hashes = append(hashes, emailHash(*email))
	}
	for _, subject := range subjects {
		hashes = append(hashes, discordHash(subject))
	}
	return hashes, nil
}

func checkBarred(ctx context.Context, tx pgx.Tx, hashes ...[]byte) error {
	var barred bool
	if err := tx.QueryRow(ctx, `select exists (select from barred_sign_ups where hash = any($1))`, hashes).Scan(&barred); err != nil {
		return fmt.Errorf("check who is barred: %w", err)
	}
	if barred {
		return ErrBarred
	}
	return nil
}

func (s *Service) TellSuspended(ctx context.Context, userID uuid.UUID, reason string, until *time.Time) {
	line := "You can't use your account until staff end the suspension."
	if until != nil {
		line = "You can't use your account until " + until.UTC().Format(noticeDay) + "."
	}
	s.Tell(ctx, userID, Notice{
		Subject: "Your Illarin account is suspended",
		Line:    line + " Your works stay up. " + mistake + "Illarin staff wrote: " + reason,
		Action:  "Open Illarin", Path: "/sign-in",
	})
}

func (s *Service) TellSuspensionEnded(ctx context.Context, userID uuid.UUID) {
	s.Tell(ctx, userID, Notice{
		Subject: "You can use your Illarin account again",
		Line:    "Illarin staff ended the suspension.",
		Action:  "Open Illarin", Path: "/sign-in",
	})
}

func (s *Service) TellClosed(ctx context.Context, userID uuid.UUID, reason string, erased time.Time, mayCopy bool) {
	line := "Your works and profile are hidden now and erased on " + erased.UTC().Format(noticeDay) + "."
	if mayCopy {
		line += " Until then you can sign in and download your data."
	}
	s.Tell(ctx, userID, Notice{
		Subject: "Your Illarin account was closed",
		Line:    line + " " + mistake + "Illarin staff wrote: " + reason,
		Action:  "Open Illarin", Path: "/sign-in",
	})
}

func (s *Service) TellReopened(ctx context.Context, userID uuid.UUID) {
	s.Tell(ctx, userID, Notice{
		Subject: "Your Illarin account is open again",
		Line:    "Your works and profile are back.",
		Action:  "Open Illarin", Path: "/sign-in",
	})
}
