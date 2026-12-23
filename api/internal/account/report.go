package account

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	reportNoteLimit   = 1000
	reportHourlyLimit = 20
)

var (
	ErrTooManyReports = errors.New("the account sent too many reports this hour")
	ErrOwnProfile     = errors.New("nobody can report their own profile")

	reportReasons = []string{"minors", "person", "harassment", "stolen", "impersonation", "spam", "other"}
)

func (s *Service) ReportProfile(ctx context.Context, reporter uuid.UUID, handle, reason, rawNote string) error {
	if !slices.Contains(reportReasons, reason) {
		return FieldError{Field: "reason", Message: "Choose what is wrong with this profile."}
	}
	note, err := plainField("note", rawNote, reportNoteLimit, true)
	if err != nil {
		return err
	}
	if note == "" && reason == "other" {
		return FieldError{Field: "note", Message: "Say what is wrong, so staff know what to look for."}
	}
	var profile uuid.UUID
	var sent int
	err = s.pool.QueryRow(ctx, `
		select id, (select count(*) from reports where reporter_id = $2 and created_at > now() - interval '1 hour')
		  from users where username = $1
	`, handle, reporter).Scan(&profile, &sent)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return ErrProfileNotFound
	case err != nil:
		return fmt.Errorf("read the profile to report: %w", err)
	case profile == reporter:
		return ErrOwnProfile
	case sent >= reportHourlyLimit:
		return ErrTooManyReports
	}
	if _, err := s.pool.Exec(ctx, `insert into reports (profile_id, reporter_id, reason, note) values ($1, $2, $3, $4)`,
		profile, reporter, reason, note); err != nil {
		return fmt.Errorf("keep a report: %w", err)
	}
	return nil
}
