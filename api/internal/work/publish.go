package work

import (
	"context"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrPublishFloor = errors.New("the draft is not ready to publish")

const (
	nameRequirement     = "name"
	nsfwFlagRequirement = "adult_content"
	exportRequirement   = "export"
	mediaRequirement    = "media"
	uploadRequirement   = "upload"
)

type ReadinessItem struct {
	ID      string
	Label   string
	Detail  string
	Met     bool
	BlockID *uuid.UUID
}

func Ready(items []ReadinessItem) bool {
	for _, item := range items {
		if !item.Met {
			return false
		}
	}
	return true
}

func PublishedShortfall(workType, name string, isNSFW *bool, blocks []block.Block) []ReadinessItem {
	items := Readiness(workType, name, isNSFW, blocks)
	if Ready(items) {
		return nil
	}
	return items
}

func Readiness(workType, name string, isNSFW *bool, blocks []block.Block) []ReadinessItem {
	items := []ReadinessItem{
		{
			ID:     nameRequirement,
			Label:  "Name",
			Detail: fmt.Sprintf("Give this %s a name.", workType),
			Met:    name != "",
		},
		{
			ID:     nsfwFlagRequirement,
			Label:  "Adult content answer",
			Detail: "Say whether this contains adult content.",
			Met:    isNSFW != nil,
		},
	}
	for _, check := range block.ContentFloor(workType, blocks) {
		items = append(items, ReadinessItem{
			ID: check.ID, Label: check.Label, Detail: check.Detail,
			Met: check.Met, BlockID: check.BlockID,
		})
	}
	return items
}

func (s *Service) CandidateReadiness(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	workType, name string,
	isNSFW *bool,
	blocks []block.Block,
) ([]ReadinessItem, error) {
	items := Readiness(workType, name, isNSFW, blocks)
	if err := missingWork(summary.Write(ctx, tx, s.reg, workID)); err != nil {
		return nil, err
	}
	var downloads int
	if err := tx.QueryRow(ctx, `select jsonb_array_length(formats) from drafted_works where id = $1`, workID).Scan(&downloads); err != nil {
		return nil, fmt.Errorf("read the formats to publish: %w", err)
	}
	items = append(items, ReadinessItem{
		ID:     exportRequirement,
		Label:  "A file to download",
		Detail: fmt.Sprintf("No format Illarin writes can hold this %s as it stands.", workType),
		Met:    downloads > 0 || !s.reg.WritesType(workType),
	})
	pictures, err := picturesReady(ctx, tx, workID)
	if err != nil {
		return nil, err
	}
	items = append(items, ReadinessItem{
		ID:     mediaRequirement,
		Label:  "Images",
		Detail: "An image on this page is missing its file.",
		Met:    pictures,
	})
	reviewed, err := uploadReviewed(ctx, tx, workID)
	if err != nil {
		return nil, err
	}
	items = append(items, ReadinessItem{
		ID:     uploadRequirement,
		Label:  "Uploaded file",
		Detail: "Accept or discard the file you uploaded.",
		Met:    reviewed,
	})
	return items, nil
}

func picturesReady(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (bool, error) {
	var ready bool
	err := tx.QueryRow(ctx, `
		select not exists (
			select from unnest(version_pictures(draft_of($1))) wanted (id)
			 where not exists (
				select from work_media media
				 where media.id = wanted.id and media.work_id = $1 and media.blob_id is not null))
	`, workID).Scan(&ready)
	if err != nil {
		return false, fmt.Errorf("read the pictures to publish: %w", err)
	}
	return ready, nil
}

func uploadReviewed(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (bool, error) {
	var reviewed bool
	err := tx.QueryRow(ctx, `
		select not exists (
			select 1 from upload_operations
			 where target_work_id = $1 and status = 'preview')
	`, workID).Scan(&reviewed)
	if err != nil {
		return false, fmt.Errorf("read the uploads waiting on this work: %w", err)
	}
	return reviewed, nil
}
