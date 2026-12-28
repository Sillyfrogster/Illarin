package upload

import (
	"context"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/preset"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const presetVariable = "preset_lumiverse_variable"

// a range counts once for each version with it
func (s *Service) FillRanges(ctx context.Context) (int, error) {
	rows, err := s.pool.Query(ctx, `
		select distinct version.work_id
		  from work_kept_data kept join work_versions version on version.id = kept.version_id
		 where kept.namespace = $1 and kept.payload ->> 'type' = $2
	`, presetVariable, string(part.WidgetRange))
	if err != nil {
		return 0, fmt.Errorf("list presets with ranges: %w", err)
	}
	works, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return 0, fmt.Errorf("list presets with ranges: %w", err)
	}
	filled := 0
	for _, workID := range works {
		if err := inPlace(ctx, s.pool, workID, func(ctx context.Context, tx pgx.Tx) error {
			versions, err := versionsWhere(ctx, tx, workID, `id in (select version_id from work_kept_data where namespace = $2)`, presetVariable)
			if err != nil {
				return err
			}
			for _, version := range versions {
				found, err := fillVersionRanges(ctx, tx, workID, version)
				if err != nil {
					return err
				}
				filled += found
			}
			return nil
		}); err != nil {
			return filled, fmt.Errorf("fill a preset's ranges: %w", err)
		}
	}
	return filled, nil
}

func fillVersionRanges(ctx context.Context, tx pgx.Tx, workID uuid.UUID, version work.FullVersion) (int, error) {
	var before, after []format.Remainder
	for _, one := range version.Parts {
		options, ok := one.Content.(part.VariableSchema)
		if !ok {
			continue
		}
		for at, option := range options.Variables {
			for _, row := range asRemainder(version.Preserved) {
				if row.OwnerID != option.ID || row.Namespace != presetVariable {
					continue
				}
				read, left, found := preset.ReadKeptRange(option, row.Payload)
				if !found {
					continue
				}
				options.Variables[at] = read
				before = append(before, row)
				row.Payload = left
				after = append(after, row)
			}
		}
	}
	if len(before) == 0 {
		return 0, nil
	}
	if err := replaceKept(ctx, tx, workID, version.ID, before, after); err != nil {
		return 0, err
	}
	return len(before), saveInPlace(ctx, tx, workID, version.ID, version.Parts, nil)
}
