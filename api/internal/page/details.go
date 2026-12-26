package page

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

const (
	MaxNameRunes = 200
	// an extension's whole README is kept in its look
	MaxLookBytes = 2 << 20
)

var (
	ErrNameTooLong        = errors.New("the name is too long")
	ErrBlurbTooLong       = errors.New("the blurb is too long")
	ErrInvalidLook        = errors.New("the look is not an object or is too large")
	ErrRatingUnanswerable = errors.New("a published work needs an adult content answer")
)

type Details struct {
	OwnerID uuid.UUID
	WorkID  uuid.UUID
	Name    string
	Blurb   string
	Tags    []string
	IsNSFW  *bool
	Look    json.RawMessage
}

func (s *Service) SetDetails(ctx context.Context, in Details, candidate *work.Candidate) error {
	name := strings.TrimSpace(in.Name)
	if utf8.RuneCountInString(name) > MaxNameRunes {
		return fmt.Errorf("%w: %d characters is past %d", ErrNameTooLong,
			utf8.RuneCountInString(name), MaxNameRunes)
	}
	if utf8.RuneCountInString(in.Blurb) > format.MaxBlurbRunes {
		return fmt.Errorf("%w: %d characters is past %d", ErrBlurbTooLong,
			utf8.RuneCountInString(in.Blurb), format.MaxBlurbRunes)
	}
	if in.Look != nil && (len(in.Look) > MaxLookBytes || in.Look[0] != '{') {
		return ErrInvalidLook
	}
	tags := in.Tags
	if tags != nil {
		var err error
		tags, err = format.CheckTags(tags)
		if err != nil {
			return err
		}
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := candidate.LockDraft(ctx, tx, in.OwnerID, in.WorkID); err != nil {
		return err
	}

	var lifecycle string
	if err := tx.QueryRow(ctx, `select lifecycle from works where id = $1`, in.WorkID).Scan(&lifecycle); err != nil {
		return err
	}

	if in.IsNSFW == nil && work.Lifecycle(lifecycle) != work.LifecycleDraft {
		return ErrRatingUnanswerable
	}
	if _, err := tx.Exec(ctx, `
		with touched as (
			update works set updated_at = now() where id = $1 returning id, adult_by_staff
		)
		update work_versions draft set name = $2, blurb = $3,
		       is_nsfw = case when touched.adult_by_staff then draft.is_nsfw else $4 end,
		       tags = coalesce($5::text[], draft.tags), look = coalesce($6::jsonb, draft.look)
		  from touched where draft.work_id = touched.id and draft.number is null
	`, in.WorkID, name, in.Blurb, in.IsNSFW, tags, in.Look); err != nil {
		return fmt.Errorf("save work header: %w", err)
	}
	return candidate.Commit(ctx, tx, in.WorkID)
}
