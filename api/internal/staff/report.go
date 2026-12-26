package staff

import (
	"context"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/readerkey"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	// EventRetentionDays is how long a raw event stays before the nightly rollup deletes it
	EventRetentionDays  = 30
	topWorks            = 10
	rollupAfterMidnight = 20 * time.Minute
)

// ReportLengths are the runs of days a report can cover
var ReportLengths = []int{7, 30, 90}

// RunRollup rolls up once at start and then every day shortly after midnight UTC until the context ends
func (s *Service) RunRollup(ctx context.Context, onError func(error)) {
	for {
		if err := s.Rollup(ctx, time.Now()); err != nil && ctx.Err() == nil && onError != nil {
			onError(err)
		}
		next := time.Now().UTC().Truncate(24 * time.Hour).Add(24*time.Hour + rollupAfterMidnight)
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Until(next)):
		}
	}
}

// Rollup writes the totals for every complete day, ranks works by their last 30 days, deletes events past their retention and earlier days' reader keys and counted sends
func (s *Service) Rollup(ctx context.Context, now time.Time) error {
	today := now.UTC().Truncate(24 * time.Hour)
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin the rollup: %w", err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `
		insert into daily_totals (day, kind, work_id, count)
		select day, kind, work_id, count(*) from events where day < $1::date
		 group by day, kind, work_id
		on conflict (day, kind, work_id) do update set count = excluded.count
	`, day(today)); err != nil {
		return fmt.Errorf("roll events into daily totals: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from events where day < $1::date`,
		day(today.AddDate(0, 0, -EventRetentionDays))); err != nil {
		return fmt.Errorf("delete events past their retention: %w", err)
	}
	if err := readerkey.Forget(ctx, tx, today); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from counted_sends where day < $1::date`, day(today)); err != nil {
		return fmt.Errorf("delete earlier counted sends: %w", err)
	}
	if _, err := tx.Exec(ctx, `select rank_works($1::date)`, day(today)); err != nil {
		return fmt.Errorf("rank works by their last 30 days: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit the rollup: %w", err)
	}
	return nil
}

// Report reads the days through today and as many before them, quiet days included
func (s *Service) Report(ctx context.Context, now time.Time, length int) (Report, error) {
	through := now.UTC().Truncate(24 * time.Hour)
	from := through.AddDate(0, 0, -(length - 1))
	start := from.AddDate(0, 0, -length)
	days := make([]ReportDay, 2*length)
	for i := range days {
		days[i].Day = day(start.AddDate(0, 0, i))
	}
	report := Report{From: day(from), Through: day(through), Before: days[:length], Days: days[length:]}
	rows, err := s.pool.Query(ctx, `
		select day, kind, sum(count)::int from (
			select day, kind, count from daily_totals where day >= $1::date and day < $2::date
			union all
			select day, kind, count(*)::int from events where day = $2::date group by day, kind
		) as counted group by day, kind
	`, day(start), report.Through)
	if err != nil {
		return Report{}, fmt.Errorf("read the daily totals: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var on time.Time
		var kind string
		var count int
		if err := rows.Scan(&on, &kind, &count); err != nil {
			return Report{}, fmt.Errorf("read a daily total: %w", err)
		}
		entry := &days[int(on.Sub(start).Hours()/24)]
		switch kind {
		case "visit":
			entry.Visits = count
		case "download":
			entry.Downloads = count
		case "send":
			entry.Sends = count
		case "sign_up":
			entry.SignUps = count
		case "publish":
			entry.Publishes = count
		}
	}
	if err := rows.Err(); err != nil {
		return Report{}, fmt.Errorf("read the daily totals: %w", err)
	}
	report.TopWorks, err = s.topWorks(ctx, day(start), report.From, report.Through)
	return report, err
}

func (s *Service) topWorks(ctx context.Context, start, from, through string) ([]ReportWork, error) {
	rows, err := s.pool.Query(ctx, `
		select total.work_id, work.name, work.type, coalesce(owner.username, ''), work.cover_media_id, work.is_nsfw,
		       coalesce(sum(total.count) filter (where total.day >= $2::date), 0)::int as downloads,
		       coalesce(sum(total.count) filter (where total.day < $2::date), 0)::int
		  from (
			select day, work_id, count from daily_totals
			 where kind = 'download' and day >= $1::date and day < $3::date
			union all
			select day, work_id, count(*)::int from events
			 where kind = 'download' and day = $3::date group by day, work_id
		  ) total
		  join shown_works work on work.id = total.work_id
		  left join users owner on owner.id = work.owner_id
		 group by total.work_id, work.name, work.type, work.cover_media_id, work.is_nsfw, owner.username
		having sum(total.count) filter (where total.day >= $2::date) > 0
		 order by downloads desc, work.name limit $4
	`, start, from, through, topWorks)
	if err != nil {
		return nil, fmt.Errorf("read the most downloaded works: %w", err)
	}
	works, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ReportWork, error) {
		var top ReportWork
		var cover *uuid.UUID
		var nsfw *bool
		if err := row.Scan(&top.ID, &top.Name, &top.Type, &top.Creator, &cover, &nsfw, &top.Downloads, &top.Before); err != nil {
			return ReportWork{}, err
		}
		if cover != nil {
			address := s.works.ImageAddress(*cover, "thumb", nsfw != nil && *nsfw, false)
			top.Cover = &address
		}
		return top, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read a most downloaded work: %w", err)
	}
	return works, nil
}

func day(at time.Time) string {
	return at.Format(time.DateOnly)
}
