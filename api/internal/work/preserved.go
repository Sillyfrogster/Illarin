package work

import (
	"context"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type PreservedData struct {
	Name       string
	Bytes      int
	Picture    *PreservedPicture
	LooseTexts []string
}

func (s *Service) PreservedData(
	ctx context.Context,
	ownerID uuid.UUID,
	workID uuid.UUID,
) ([]PreservedData, error) {
	originalFormat, err := s.originalFormatOf(ctx, ownerID, workID)
	if err != nil {
		return nil, err
	}
	rows, err := s.pool.Query(ctx, `
		select namespace, sum(length(payload::text))::bigint, min(payload::text)
		  from work_kept_data
		 where version_id = working_of($1)
		 group by namespace
		 order by namespace
	`, workID)
	if err != nil {
		return nil, fmt.Errorf("read preserved data: %w", err)
	}
	defer rows.Close()

	declaration, declared := s.reg.Declaration(originalFormat)
	found := make([]PreservedData, 0)
	for rows.Next() {
		var name, sample string
		var size int64
		if err := rows.Scan(&name, &size, &sample); err != nil {
			return nil, fmt.Errorf("read preserved data: %w", err)
		}
		if declared && declaration.RecordsNothing(name, []byte(sample)) {
			continue
		}
		found = append(found, PreservedData{Name: name, Bytes: int(size)})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read preserved data: %w", err)
	}
	pictures, err := s.preservedPictures(ctx, workID)
	if err != nil {
		return nil, err
	}
	for i := range found {
		found[i].Picture = pictures[found[i].Name]
		if !character.HoldsLookText(found[i].Name) {
			continue
		}
		if found[i].LooseTexts, err = s.looseTexts(ctx, workID, found[i].Name); err != nil {
			return nil, err
		}
	}
	return found, nil
}

func (s *Service) looseTexts(ctx context.Context, workID uuid.UUID, namespace string) ([]string, error) {
	var loose []string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		working, err := ReadWorking(ctx, tx, workID)
		if err != nil {
			return err
		}
		for _, row := range working.Preserved {
			if row.Namespace == namespace {
				loose = character.LooseTexts(namespace, []byte(row.Payload), working.Parts)
			}
		}
		return nil
	})
	return loose, err
}

func (s *Service) DeletePreservedData(
	ctx context.Context,
	ownerID uuid.UUID,
	workID uuid.UUID,
	namespace string,
	candidate *Candidate,
) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	if _, err := candidate.LockDraft(ctx, tx, ownerID, workID); err != nil {
		return err
	}
	result, err := tx.Exec(ctx, `
		delete from work_kept_data where version_id = draft_of($1) and namespace = $2
	`, workID, namespace)
	if err != nil {
		return fmt.Errorf("delete preserved %s: %w", namespace, err)
	}
	if result.RowsAffected() == 0 {
		return ErrNotFound
	}
	if err := summary.Write(ctx, tx, s.reg, workID); err != nil {
		return err
	}
	return candidate.Commit(ctx, tx, workID)
}

func DropUnownedPreservedData(ctx context.Context, tx pgx.Tx, workID uuid.UUID, parts []part.Part) error {
	return dropPreservedData(ctx, tx, workID, parts, format.OwnerWork)
}

// removed items keep their data until the work is published, so undoing a removal gets it back
func DropRemovedPartData(ctx context.Context, tx pgx.Tx, workID uuid.UUID, parts []part.Part) error {
	return dropPreservedData(ctx, tx, workID, parts, format.OwnerWork, format.OwnerItem)
}

func dropPreservedData(ctx context.Context, tx pgx.Tx, workID uuid.UUID, parts []part.Part, spared ...format.Owner) error {
	owners := make([]uuid.UUID, 0)
	for _, element := range parts {
		owners = append(owners, element.ID)
		owners = append(owners, part.ItemIDs(element.Content)...)
	}
	types := make([]string, 0, len(spared))
	for _, owner := range spared {
		types = append(types, string(owner))
	}
	if _, err := tx.Exec(ctx, `
		delete from work_kept_data
		 where version_id = draft_of($1) and owner_type <> all($2) and owner_id <> all($3)
	`, workID, types, owners); err != nil {
		return fmt.Errorf("drop preserved data with no owner: %w", err)
	}
	return nil
}

func (s *Service) originalFormatOf(
	ctx context.Context,
	ownerID uuid.UUID,
	workID uuid.UUID,
) (string, error) {
	var originalFormat *string
	err := s.pool.QueryRow(ctx, `
		select original_format
		  from drafted_works
		 where id = $1 and owner_id = $2 and deleted_at is null
	`, workID, ownerID).Scan(&originalFormat)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("read the original format: %w", err)
	}
	if originalFormat == nil {
		return "", nil
	}
	return *originalFormat, nil
}
