package version

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	MaxSummaryRunes      = 200
	MaxNotesRunes        = 4000
	MaxVersionLabelRunes = 60
)

var (
	ErrSummaryTooLong   = errors.New("the version text is too long")
	ErrNothingToPublish = errors.New("nothing has changed since the last version")
)

type PublishRequest struct {
	OwnerID      uuid.UUID
	WorkID       uuid.UUID
	Summary      string
	Notes        string
	VersionLabel string
	Notify       bool
}

func (s *Service) PublishVersion(
	ctx context.Context,
	in PublishRequest,
	candidate *work.Candidate,
) (Version, []work.ReadinessItem, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Version{}, nil, err
	}
	defer tx.Rollback(ctx)
	if _, err := candidate.Lock(ctx, tx, in.OwnerID, in.WorkID); err != nil {
		return Version{}, nil, err
	}
	recorded, items, err := s.PublishLocked(ctx, tx, in)
	if err != nil {
		return Version{}, items, err
	}
	if err := candidate.Commit(ctx, tx, in.WorkID); err != nil {
		return Version{}, nil, err
	}
	return recorded, items, nil
}

// PublishLocked publishes a work while its editable row is locked by the caller.
func (s *Service) PublishLocked(ctx context.Context, tx pgx.Tx, in PublishRequest) (Version, []work.ReadinessItem, error) {
	in.Summary = strings.TrimSpace(in.Summary)
	in.Notes = strings.TrimSpace(in.Notes)
	in.VersionLabel = strings.TrimSpace(in.VersionLabel)
	if utf8.RuneCountInString(in.Summary) > MaxSummaryRunes ||
		utf8.RuneCountInString(in.Notes) > MaxNotesRunes ||
		utf8.RuneCountInString(in.VersionLabel) > MaxVersionLabelRunes {
		return Version{}, nil, ErrSummaryTooLong
	}

	var workType string
	var takenDown bool
	err := tx.QueryRow(ctx, `select type, taken_down_at is not null from works where id = $1 and owner_id = $2`,
		in.WorkID, in.OwnerID).Scan(&workType, &takenDown)
	if err != nil {
		return Version{}, nil, err
	}
	var name, lifecycle string
	var isNSFW *bool
	var drafted bool
	err = tx.QueryRow(ctx, `
		select name, is_nsfw, lifecycle, draft_of(id) is not null from drafted_works where id = $1
	`, in.WorkID).Scan(&name, &isNSFW, &lifecycle, &drafted)
	if err != nil {
		return Version{}, nil, fmt.Errorf("read the work to publish a version of: %w", err)
	}
	if work.Lifecycle(lifecycle) != work.LifecyclePublished {
		return Version{}, nil, work.ErrWorkIsDraft
	}
	if !drafted {
		return Version{}, nil, ErrNothingToPublish
	}

	blocks, err := block.ReadWorking(ctx, tx, in.WorkID)
	if err != nil {
		return Version{}, nil, err
	}
	if err := work.DropUnownedPreservedData(ctx, tx, in.WorkID, blocks); err != nil {
		return Version{}, nil, err
	}
	items, err := s.works.CandidateReadiness(ctx, tx, in.WorkID, workType, name, isNSFW, blocks)
	if err != nil {
		return Version{}, nil, err
	}
	if !work.Ready(items) {
		return Version{}, items, work.ErrPublishFloor
	}

	changes, err := s.works.DraftedChanges(ctx, tx, in.WorkID)
	if err != nil {
		return Version{}, nil, err
	}
	if !changes.Any {
		return Version{}, nil, ErrNothingToPublish
	}

	if !changes.Content {
		shown, err := s.updatePage(ctx, tx, in.WorkID)
		return shown, items, err
	}

	recorded, err := s.record(ctx, tx, in)
	if err != nil {
		return Version{}, nil, err
	}
	if in.Notify && !takenDown {
		if err := tellFollowers(ctx, tx, recorded); err != nil {
			return Version{}, nil, err
		}
	}
	return recorded, items, nil
}

// updatePage shows readers the page as it stands under the version they already have, and tells nobody
func (s *Service) updatePage(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (Version, error) {
	shown := Version{WorkID: workID}
	err := tx.QueryRow(ctx, `
		select version.id, number, recorded_at, version_label, summary, notes
		  from update_published_page($1) published (id) join work_versions version on version.id = published.id
	`, workID).Scan(&shown.ID, &shown.Number, &shown.RecordedAt, &shown.VersionLabel,
		&shown.Summary, &shown.Notes)
	if err != nil {
		return Version{}, fmt.Errorf("update the published page: %w", err)
	}
	return shown, nil
}

func (s *Service) record(
	ctx context.Context,
	tx pgx.Tx,
	in PublishRequest,
) (Version, error) {
	if _, err := tx.Exec(ctx, `update works set updated_at = now() where id = $1`, in.WorkID); err != nil {
		return Version{}, fmt.Errorf("mark the work as changed: %w", err)
	}
	var chosenLabel *string
	if in.VersionLabel != "" {
		chosenLabel = &in.VersionLabel
	}
	var versionID pgtype.UUID
	err := tx.QueryRow(ctx, `select publish_draft($1, $2, $3, $4)`,
		in.WorkID, in.Summary, in.Notes, chosenLabel).Scan(&versionID)
	if err != nil {
		return Version{}, fmt.Errorf("record the version: %w", err)
	}
	if !versionID.Valid {
		return Version{}, work.ErrNotFound
	}
	recorded := Version{
		ID: versionID.Bytes, WorkID: in.WorkID, ContentChanged: true,
	}
	err = tx.QueryRow(ctx, `
		select number, recorded_at, version_label, summary, notes
		  from work_versions where id = $1
	`, recorded.ID).Scan(&recorded.Number, &recorded.RecordedAt, &recorded.VersionLabel,
		&recorded.Summary, &recorded.Notes)
	if err != nil {
		return Version{}, fmt.Errorf("read the recorded version: %w", err)
	}
	return recorded, nil
}
