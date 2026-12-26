package page

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// a day with no work holds follows of the creator themselves
type StatDay struct {
	Day       time.Time
	WorkID    *uuid.UUID
	Downloads int
	Follows   int
}

type StatVersion struct {
	Day     time.Time
	WorkID  uuid.UUID
	Name    string
	Number  int
	Initial bool
}

// days on which nothing happened are left out
func (s *Service) CreatorStats(ctx context.Context, owner uuid.UUID, since time.Time) ([]StatDay, []StatVersion, error) {
	rows, err := s.pool.Query(ctx, `
		select counts.day, counts.work_id,
		       coalesce(sum(counts.count) filter (where counts.kind in ('download', 'send')), 0)::int,
		       coalesce(sum(counts.count) filter (where counts.kind = 'follow'), 0)::int
		  from work_day_counts counts
		  join works work on work.id = counts.work_id
		 where work.owner_id = $1 and work.deleted_at is null
		   and counts.day >= $2::date and counts.kind in ('download', 'send', 'follow')
		 group by counts.day, counts.work_id
		union all
		select (created_at at time zone 'utc')::date, null, 0, count(*)::int
		  from creator_follows
		 where creator_id = $1 and created_at >= $2
		 group by 1
		 order by 1
	`, owner, since)
	if err != nil {
		return nil, nil, fmt.Errorf("read a creator's daily counts: %w", err)
	}
	days, err := pgx.CollectRows(rows, pgx.RowToStructByPos[StatDay])
	if err != nil {
		return nil, nil, fmt.Errorf("read a creator's daily counts: %w", err)
	}
	rows, err = s.pool.Query(ctx, `
		select (version.recorded_at at time zone 'utc')::date, work.id, work.name, version.number, version.initial_recorded
		  from work_versions version
		  join shown_works work on work.id = version.work_id
		 where work.owner_id = $1 and work.lifecycle = 'published' and work.deleted_at is null
		   and version.number is not null and version.withdrawn_at is null and version.recorded_at >= $2
		 order by version.recorded_at, version.number
	`, owner, since)
	if err != nil {
		return nil, nil, fmt.Errorf("read a creator's versions: %w", err)
	}
	versions, err := pgx.CollectRows(rows, pgx.RowToStructByPos[StatVersion])
	if err != nil {
		return nil, nil, fmt.Errorf("read a creator's versions: %w", err)
	}
	return days, versions, nil
}
