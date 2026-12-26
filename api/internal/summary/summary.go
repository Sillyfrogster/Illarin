package summary

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrNotFound = errors.New("work not found")

// Write stores the formats a work's draft can be downloaded in, inside the transaction that changed it
func Write(ctx context.Context, tx pgx.Tx, reg *format.Registry, workID uuid.UUID) error {
	var versionID *uuid.UUID
	if err := tx.QueryRow(ctx, `select draft_of($1)`, workID).Scan(&versionID); err != nil {
		return fmt.Errorf("find the draft to measure: %w", err)
	}
	if versionID == nil {
		return ErrNotFound
	}
	return write(ctx, tx, reg, *versionID)
}

func write(ctx context.Context, tx pgx.Tx, reg *format.Registry, versionID uuid.UUID) error {
	offered, err := Formats(ctx, tx, reg, versionID)
	if err != nil {
		return err
	}
	stored, err := json.Marshal(offered)
	if err != nil {
		return fmt.Errorf("write the formats: %w", err)
	}
	if _, err := tx.Exec(ctx, `update work_versions set formats = $2, formats_stamp = $3 where id = $1`,
		versionID, stored, reg.CapabilityStamp()); err != nil {
		return fmt.Errorf("store the formats: %w", err)
	}
	return nil
}

func Formats(ctx context.Context, q db.DBTX, reg *format.Registry, versionID uuid.UUID) ([]format.Offered, error) {
	var workType, originalFormat string
	err := q.QueryRow(ctx, `
		select work.type, coalesce(version.original_format, '')
		  from work_versions version join works work on work.id = version.work_id
		 where version.id = $1
	`, versionID).Scan(&workType, &originalFormat)
	if err != nil {
		return nil, fmt.Errorf("read the work to measure: %w", err)
	}
	parts, err := part.Read(ctx, q, versionID)
	if err != nil {
		return nil, err
	}
	kept, err := readKept(ctx, q, versionID)
	if err != nil {
		return nil, err
	}
	return reg.OfferedFormats(format.CapabilitySubject{
		Type: workType, OriginalFormat: originalFormat, Parts: parts, Preserved: kept,
	}), nil
}

// readKept skips the bytes of archived files, which can be large and are only counted
func readKept(ctx context.Context, q db.DBTX, versionID uuid.UUID) ([]format.Remainder, error) {
	rows, err := q.Query(ctx, `
		select owner_type, owner_id, namespace,
		       case when namespace like 'archive:%' and namespace not like '%.json' then 'null'
		            else payload::text end
		  from work_kept_data where version_id = $1
		 order by namespace, owner_id
	`, versionID)
	if err != nil {
		return nil, fmt.Errorf("read the kept data to measure: %w", err)
	}
	kept, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (format.Remainder, error) {
		var one format.Remainder
		return one, row.Scan(&one.Owner, &one.OwnerID, &one.Namespace, &one.Payload)
	})
	if err != nil {
		return nil, fmt.Errorf("read the kept data to measure: %w", err)
	}
	return kept, nil
}

func Offered(stored []byte) ([]format.Offered, error) {
	offered := make([]format.Offered, 0)
	if err := json.Unmarshal(stored, &offered); err != nil {
		return nil, fmt.Errorf("read the stored formats: %w", err)
	}
	return offered, nil
}

// RecomputeStaleFormats measures again every draft and published version that another build measured
func RecomputeStaleFormats(ctx context.Context, pool *pgxpool.Pool, reg *format.Registry) (int, error) {
	rows, err := pool.Query(ctx, `
		select version.id
		  from work_versions version join works work on work.id = version.work_id
		 where version.formats_stamp <> $1 and work.deleted_at is null
		   and (version.number is null or version.id = work.published_version_id)
		 order by version.id
	`, reg.CapabilityStamp())
	if err != nil {
		return 0, fmt.Errorf("find versions to measure: %w", err)
	}
	stale, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return 0, fmt.Errorf("find versions to measure: %w", err)
	}
	for _, versionID := range stale {
		if err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			return write(ctx, tx, reg, versionID)
		}); err != nil {
			return 0, fmt.Errorf("measure version %s: %w", versionID, err)
		}
	}
	return len(stale), nil
}
