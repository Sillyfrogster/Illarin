package version

import (
	"context"

	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Service) CompareDraftedChanges(ctx context.Context, ownerID, workID uuid.UUID, candidate *work.Candidate) ([]ChangeGroup, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if _, err := candidate.Lock(ctx, tx, ownerID, workID); err != nil {
		return nil, err
	}
	later, err := readForOwner(ctx, tx, workID, work.ReadWorking)
	if err != nil {
		return nil, err
	}
	earlier, err := readForOwner(ctx, tx, workID, work.ReadShown)
	if err != nil {
		return nil, err
	}
	groups := compareVersions(earlier, later, s.works.Registry().FileFields(later.Type))
	if !sameMedia(earlier.OriginalFileID, later.OriginalFileID) {
		groups = AddGroup(groups, "original_file", "File", []Change{{Type: ChangeEdited, Name: "The file you uploaded"}})
	}
	for _, group := range groups {
		for i := range group.Changes {
			change := &group.Changes[i]
			if change.BeforeMedia != nil {
				change.BeforeImage = s.works.ImageAddress(*change.BeforeMedia, "thumb", false, true)
			}
			if change.AfterMedia != nil {
				change.AfterImage = s.works.ImageAddress(*change.AfterMedia, "thumb", false, true)
			}
		}
	}
	return groups, nil
}

func readForOwner(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	read func(context.Context, pgx.Tx, uuid.UUID) (work.FullVersion, error),
) (work.FullVersion, error) {
	version, err := read(ctx, tx, workID)
	if err != nil {
		return version, err
	}
	return version, private.RestorePrompts(ctx, tx, version.ID, version.Blocks)
}
