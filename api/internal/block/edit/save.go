package edit

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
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
	role block.Role,
	update PartUpdate,
	candidate *work.Candidate,
) (block.WorkPart, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return block.WorkPart{}, err
	}
	defer tx.Rollback(ctx)

	workType, err := candidate.LockDraft(ctx, tx, ownerID, workID)
	if err != nil {
		return block.WorkPart{}, err
	}
	blocks, err := s.writePart(ctx, tx, ownerID, workType, workID, role, update)
	if err != nil {
		return block.WorkPart{}, err
	}
	if err := private.RestoreWorkingPrompts(ctx, tx, workID, blocks); err != nil {
		return block.WorkPart{}, err
	}
	parts, err := block.ServeParts(workType, blocks)
	if err != nil {
		return block.WorkPart{}, err
	}
	return parts[string(role)], candidate.Commit(ctx, tx, workID)
}

func (s *Service) writePart(
	ctx context.Context,
	tx pgx.Tx,
	ownerID uuid.UUID,
	workType string,
	workID uuid.UUID,
	role block.Role,
	update PartUpdate,
) ([]block.Block, error) {
	before, err := block.ReadWorking(ctx, tx, workID)
	if err != nil {
		return nil, err
	}
	if err := private.RestoreWorkingPrompts(ctx, tx, workID, before); err != nil {
		return nil, err
	}
	blocks, err := block.SetPart(workType, before, role, update.Content)
	if err != nil {
		return nil, err
	}
	if err := s.validatePrivatePromptApps(ctx, tx, workID, workType, blocks, update.AllowedApps); err != nil {
		return nil, invalid(err)
	}
	if !update.MakePromptsPublic {
		exposed, err := private.PromptsMadePublic(ctx, tx, workID, blocks)
		if err != nil {
			return nil, err
		}
		if len(exposed) > 0 {
			return nil, private.ExposureRefusal{Prompts: exposed}
		}
	}
	if err := private.SyncPromptFragments(ctx, tx, workID, blocks, update.AllowedApps); err != nil {
		return nil, invalid(err)
	}
	files, err := s.works.TakeFiles(ctx, workID, blocks)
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
	if err := block.SaveDraft(ctx, tx, workID, blocks); err != nil {
		return nil, err
	}
	if err := work.DropRemovedElementData(ctx, tx, workID, blocks); err != nil {
		return nil, err
	}
	if err := summary.Write(ctx, tx, s.reg, workID); err != nil {
		return nil, err
	}
	_, err = tx.Exec(ctx, `update works set updated_at = now() where id = $1`, workID)
	return blocks, err
}

func (s *Service) validatePrivatePromptApps(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	workType string,
	blocks []block.Block,
	allowedApps *[]string,
) error {
	if allowedApps == nil || !private.HasPromptFragments(blocks) {
		return nil
	}
	var originalFormat string
	if err := q.QueryRow(ctx, `select coalesce(original_format, '') from drafted_works where id = $1`, workID).Scan(&originalFormat); err != nil {
		return fmt.Errorf("read the work original format for private prompts: %w", err)
	}
	offered := s.reg.OfferedFormats(format.CapabilitySubject{
		Type: workType, OriginalFormat: originalFormat, Elements: block.Elements(blocks),
	})
	eligible := private.EligibleApps(s.reg, format.OfferedIDs(offered))
	for _, app := range *allowedApps {
		if !slices.Contains(eligible, app) {
			return fmt.Errorf("%q has no format that keeps this work's private prompts private", app)
		}
	}
	return nil
}
