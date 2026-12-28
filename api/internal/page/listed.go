package page

import (
	"context"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

type Getting struct {
	ID                uuid.UUID
	Type              string
	Name              string
	Downloads         []format.Offered
	AppFormats        []format.AppFormat
	HasPrivatePrompts bool
	LatestVersion     work.Version
}

// works that aren't public are missing from the map
func (s *Service) Listed(ctx context.Context, ids []uuid.UUID, preference work.NSFWPreference) (map[uuid.UUID]BrowseItem, error) {
	found := make(map[uuid.UUID]BrowseItem, len(ids))
	if len(ids) == 0 {
		return found, nil
	}
	tx, err := s.beginSearch(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	rows, err := db.New(tx).BrowseWorks(ctx, db.BrowseWorksParams{
		NsfwPreference: string(preference), Ids: uuidsToPgtype(ids),
		SearchWords: []string{}, Tags: []string{}, Formats: []string{}, PageSize: int32(len(ids)),
	})
	if err != nil {
		return nil, fmt.Errorf("read listed works: %w", err)
	}
	items := make([]BrowseItem, 0, len(rows))
	for _, row := range rows {
		items = append(items, s.browseItem(row, false, preference))
	}
	if err := s.wearDisplayCovers(ctx, tx, items, preference); err != nil {
		return nil, err
	}
	for _, item := range items {
		found[item.ID] = item
	}
	return found, nil
}

func (s *Service) Getting(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]Getting, error) {
	rows, err := s.pool.Query(ctx, `
		select work.id, work.type, work.name, work.formats,
		       exists (select from work_private_prompts kept where kept.version_id = work.version_id),
		       latest.id, latest.number, latest.recorded_at, latest.initial_recorded, latest.version_label, latest.summary, latest.notes
		  from listed_works work join work_versions latest on latest.id = work.published_version_id
		 where work.id = any($1)
	`, ids)
	if err != nil {
		return nil, fmt.Errorf("read how to get works: %w", err)
	}
	defer rows.Close()
	found := make(map[uuid.UUID]Getting, len(ids))
	for rows.Next() {
		var one Getting
		var formats []byte
		latest := &one.LatestVersion
		if err := rows.Scan(&one.ID, &one.Type, &one.Name, &formats, &one.HasPrivatePrompts, &latest.ID, &latest.Number,
			&latest.RecordedAt, &latest.Initial, &latest.VersionLabel, &latest.Summary, &latest.Notes); err != nil {
			return nil, fmt.Errorf("read how to get a work: %w", err)
		}
		offered, err := summary.Offered(formats)
		if err != nil {
			return nil, err
		}
		one.Downloads, one.AppFormats = s.ways(offered, one.HasPrivatePrompts)
		found[one.ID] = one
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read how to get works: %w", err)
	}
	return found, nil
}

// a work with private prompts has no downloads
func (s *Service) ways(offered []format.Offered, private bool) ([]format.Offered, []format.AppFormat) {
	apps := format.AppFormats(offered, s.reg)
	if !private {
		return offered, apps
	}
	return []format.Offered{}, slices.DeleteFunc(apps, func(one format.AppFormat) bool { return one.FileOnly })
}
