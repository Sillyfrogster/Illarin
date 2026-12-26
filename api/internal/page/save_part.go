package page

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type PartUpdate struct {
	Content           json.RawMessage
	AllowedApps       *[]string
	MakePromptsPublic bool
}

// SavePart replaces what one part of a draft holds, or adds the part
func (s *Service) SavePart(
	ctx context.Context,
	ownerID uuid.UUID,
	workID uuid.UUID,
	role part.Role,
	update PartUpdate,
	candidate *work.Candidate,
) (part.WorkPart, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return part.WorkPart{}, err
	}
	defer tx.Rollback(ctx)

	workType, err := candidate.LockDraft(ctx, tx, ownerID, workID)
	if err != nil {
		return part.WorkPart{}, err
	}
	parts, err := s.writePart(ctx, tx, ownerID, workType, workID, role, update)
	if err != nil {
		return part.WorkPart{}, err
	}
	if err := private.RestoreWorkingPrompts(ctx, tx, workID, parts); err != nil {
		return part.WorkPart{}, err
	}
	served, err := part.ServeParts(workType, parts)
	if err != nil {
		return part.WorkPart{}, err
	}
	return served[string(role)], candidate.Commit(ctx, tx, workID)
}

func (s *Service) writePart(
	ctx context.Context,
	tx pgx.Tx,
	ownerID uuid.UUID,
	workType string,
	workID uuid.UUID,
	role part.Role,
	update PartUpdate,
) ([]part.Part, error) {
	before, err := part.ReadWorking(ctx, tx, workID)
	if err != nil {
		return nil, err
	}
	if err := private.RestoreWorkingPrompts(ctx, tx, workID, before); err != nil {
		return nil, err
	}
	parts, err := part.SetPart(workType, before, role, update.Content)
	if err != nil {
		return nil, err
	}
	if err := s.validatePrivatePromptApps(ctx, tx, workID, workType, parts, update.AllowedApps); err != nil {
		return nil, fmt.Errorf("%w: %v", part.ErrInvalid, err)
	}
	if !update.MakePromptsPublic {
		exposed, err := private.PromptsMadePublic(ctx, tx, workID, parts)
		if err != nil {
			return nil, err
		}
		if len(exposed) > 0 {
			return nil, private.ExposureRefusal{Prompts: exposed}
		}
	}
	if err := private.SyncPromptFragments(ctx, tx, workID, parts, update.AllowedApps); err != nil {
		return nil, fmt.Errorf("%w: %v", part.ErrInvalid, err)
	}
	files, err := s.works.TakeFiles(ctx, workID, parts)
	if err != nil {
		return nil, err
	}
	stored := make([]uuid.UUID, len(files))
	for i, file := range files {
		stored[i] = file.BlobID
	}
	if err := s.works.EnsureAccountStorage(ctx, tx, ownerID, stored); err != nil {
		return nil, err
	}
	if err := s.works.KeepFiles(ctx, tx, workID, files); err != nil {
		return nil, err
	}
	if err := part.SaveDraft(ctx, tx, workID, parts); err != nil {
		return nil, err
	}
	if err := work.DropRemovedPartData(ctx, tx, workID, parts); err != nil {
		return nil, err
	}
	if err := summary.Write(ctx, tx, s.reg, workID); err != nil {
		return nil, err
	}
	_, err = tx.Exec(ctx, `update works set updated_at = now() where id = $1`, workID)
	return parts, err
}

func (s *Service) validatePrivatePromptApps(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	workType string,
	parts []part.Part,
	allowedApps *[]string,
) error {
	if allowedApps == nil || !private.HasPromptFragments(parts) {
		return nil
	}
	var originalFormat string
	if err := q.QueryRow(ctx, `select coalesce(original_format, '') from drafted_works where id = $1`, workID).Scan(&originalFormat); err != nil {
		return fmt.Errorf("read the work original format for private prompts: %w", err)
	}
	offered := s.reg.OfferedFormats(format.CapabilitySubject{
		Type: workType, OriginalFormat: originalFormat, Parts: parts,
	})
	eligible := private.EligibleApps(s.reg, format.OfferedIDs(offered))
	for _, app := range *allowedApps {
		if !slices.Contains(eligible, app) {
			return fmt.Errorf("%q has no format that keeps this work's private prompts private", app)
		}
	}
	return nil
}
