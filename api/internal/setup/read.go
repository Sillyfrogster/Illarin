package setup

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const mostNames = 20000

// ID is nil when signed out
type Reader struct {
	ID         *uuid.UUID
	Preference work.NSFWPreference
	App        *string
}

// hidden adult works come back blurred
func (r Reader) covers() work.NSFWPreference {
	if r.Preference == work.NSFWHidden {
		return work.NSFWBlurred
	}
	return r.Preference
}

// $1 is the reader, $2 is true for the live page only
const heads = `
	select setup.id, mine.own, maker.username,
	       coalesce((select name_style from supporters where user_id = maker.id), '') as style, page.live, page.name, page.note, setup.place,
	       setup.taken_down_at, coalesce(setup.taken_down_reason, '') as reason,
	       setup.takedown_asked_at is not null as asked, setup.takedown_final,
	       mine.own and setup_has_edits(setup.id) as waiting
	  from setups setup
	  join users maker on maker.id = setup.maker_id
	  cross join lateral (select setup.maker_id is not distinct from $1::uuid as own) mine
	  join setup_pages page on page.setup_id = setup.id and page.live = ($2 or not mine.own)
	 where setup.deleted_at is null`

type headRow struct {
	SetupHead
	live, asked, final bool
	takenDown          *time.Time
	reason             string
}

func (h *headRow) into() []any {
	return []any{&h.ID, &h.IsOwner, &h.Maker, &h.MakerStyle, &h.live, &h.Name, &h.Note, &h.Place,
		&h.takenDown, &h.reason, &h.asked, &h.final, &h.Waiting}
}

func (h *headRow) head() SetupHead {
	if h.takenDown != nil {
		h.Takedown = &page.WorkTakedown{At: *h.takenDown, Reason: h.reason, Step: page.StepOf(h.asked, h.final)}
	}
	return h.SetupHead
}

func (s *Service) Setup(ctx context.Context, id uuid.UUID, reader Reader) (Setup, error) {
	var head headRow
	err := s.pool.QueryRow(ctx, heads+`
		and setup.id = $3 and (mine.own or setup.id in (select id from linked_setups)
			or (setup.taken_down_at is not null and reads_taken_down($1)))
	`, reader.ID, false, id).Scan(head.into()...)
	if errors.Is(err, pgx.ErrNoRows) {
		return Setup{}, ErrNotFound
	}
	if err != nil {
		return Setup{}, fmt.Errorf("read a setup: %w", err)
	}
	setup := Setup{SetupHead: head.head(), Preference: string(reader.Preference)}
	rows, err := s.pool.Query(ctx, `
		select work_id, words, work_name, work_type from setup_items where setup_id = $1 and live = $2 order by position
	`, id, head.live)
	if err != nil {
		return Setup{}, fmt.Errorf("read the works of a setup: %w", err)
	}
	setup.Items, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (SetupItem, error) {
		var item SetupItem
		var called SetupWorkName
		item.Called = &called
		return item, row.Scan(&item.Work, &item.Words, &called.Name, &called.Type)
	})
	if err != nil {
		return Setup{}, fmt.Errorf("read the works of a setup: %w", err)
	}
	return setup, s.fill(ctx, &setup, reader)
}

func (s *Service) fill(ctx context.Context, setup *Setup, reader Reader) error {
	ids := make([]uuid.UUID, len(setup.Items))
	for at, item := range setup.Items {
		ids[at] = *item.Work
	}
	shown, err := s.pages.Listed(ctx, ids, reader.covers())
	if err != nil {
		return err
	}
	gets, err := s.pages.Getting(ctx, ids)
	if err != nil {
		return err
	}
	apps := map[uuid.UUID][]connect.AppState{}
	if reader.ID != nil {
		if apps, err = s.sends.AppsForWorks(ctx, *reader.ID, ids); err != nil {
			return err
		}
	}
	for at, id := range ids {
		item := &setup.Items[at]
		work, public := shown[id]
		if !public {
			if !setup.IsOwner {
				*item = SetupItem{}
			}
			continue
		}
		item.Shown = &page.ToAPIBrowseWorks([]page.BrowseItem{work})[0]
		if get, found := gets[id]; found {
			latest := page.ToRecordedVersion(get.LatestVersion)
			item.Get = &SetupGet{
				ID: id, Name: get.Name, Type: page.WorkDetailType(get.Type), HasPrivatePrompts: get.HasPrivatePrompts,
				AppFormats: page.ToAppFormats(get.AppFormats), Downloads: page.ToDownloads(get.Downloads),
				LatestVersion: &latest, ReaderApp: reader.App, Apps: connect.ToAPIWorkConnectedApps(apps[id]),
			}
		}
	}
	return nil
}

func (s *Service) Apps(ctx context.Context, reader, id uuid.UUID) (SetupApps, error) {
	rows, err := s.pool.Query(ctx, `
		select item.work_id from setup_items item
		  join setups setup on setup.id = item.setup_id and setup.deleted_at is null
		  join listed_works work on work.id = item.work_id
		 where setup.id = $1 and item.live = (setup.maker_id <> $2)
		   and (setup.maker_id = $2 or setup.id in (select id from linked_setups))
	`, id, reader)
	if err != nil {
		return SetupApps{}, fmt.Errorf("read which works a setup sends: %w", err)
	}
	works, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return SetupApps{}, fmt.Errorf("read which works a setup sends: %w", err)
	}
	found, err := s.sends.AppsForWorks(ctx, reader, works)
	if err != nil {
		return SetupApps{}, err
	}
	answer := SetupApps{Works: make(map[uuid.UUID][]connect.WorkConnectedApp, len(found))}
	for work, apps := range found {
		answer.Works[work] = connect.ToAPIWorkConnectedApps(apps)
	}
	return answer, nil
}

// the maker also gets drafts and unlisted setups
func (s *Service) By(ctx context.Context, maker string, reader Reader, adding *uuid.UUID) ([]SetupCard, error) {
	return s.cards(ctx, reader, false, adding, `
		and maker.username = $4 and (mine.own or (setup.place = 'listed' and setup.id in (select id from linked_setups)
			and not exists (select from restricted_profiles where user_id = setup.maker_id)))`, maker)
}

// the work's creator also gets the setups they hid
func (s *Service) With(ctx context.Context, id uuid.UUID, reader Reader) (SetupsWithWork, error) {
	var own, listed, off bool
	err := s.pool.QueryRow(ctx, `
		select work.owner_id is not distinct from $2::uuid, work.id in (select id from listed_works),
		       work.id in (select work_id from works_without_setups)
		  from works work where work.id = $1 and work.deleted_at is null
		   and (work.owner_id = $2 or work.id in (select id from linked_works))
	`, id, reader.ID).Scan(&own, &listed, &off)
	if errors.Is(err, pgx.ErrNoRows) {
		return SetupsWithWork{}, ErrNotFound
	}
	if err != nil {
		return SetupsWithWork{}, fmt.Errorf("read a work that setups use: %w", err)
	}
	if !listed || (off && !own) {
		return SetupsWithWork{Off: off, Setups: []SetupCard{}}, nil
	}
	cards, err := s.cards(ctx, reader, true, &id, `
		and setup.place = 'listed' and setup.id in (select id from linked_setups)
		and setup.id in (select setup_id from setup_items where live and work_id = $3)
		and ($4 or not exists (select from setups_hidden_on_works where setup_id = setup.id and work_id = $3))`, own)
	return SetupsWithWork{Off: off, Setups: cards}, err
}

// $3 is null when no work is named
func (s *Service) cards(
	ctx context.Context, reader Reader, live bool, beside *uuid.UUID, only string, value any,
) ([]SetupCard, error) {
	rows, err := s.pool.Query(ctx, `
		with setup as (`+heads+only+`)
		select setup.*, counted.many, wings.works, coalesce(beside.words, ''), beside.words is not null,
		       $2 and exists (select from setups_hidden_on_works where setup_id = setup.id and work_id = $3)
		  from setup
		  join setups made on made.id = setup.id
		  cross join lateral (
		  	select count(*)::int as many from setup_items item where item.setup_id = setup.id and item.live = setup.live
		  ) counted
		  cross join lateral (
		  	select array(select item.work_id from setup_items item join listed_works work on work.id = item.work_id
		  	              where item.setup_id = setup.id and item.live = setup.live
		  	              order by work.cover_media_id is null, item.position limit 4) as works
		  ) wings
		  left join setup_items beside
		         on beside.setup_id = setup.id and beside.live = setup.live and beside.work_id = $3::uuid
		        and (setup.own or beside.work_id in (select id from listed_works))
		 order by made.created_at desc, made.id
	`, reader.ID, live, beside, value)
	if err != nil {
		return nil, fmt.Errorf("list setups: %w", err)
	}
	type winged struct {
		card  SetupCard
		works []uuid.UUID
	}
	found, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (winged, error) {
		var one winged
		var head headRow
		err := row.Scan(append(head.into(), &one.card.Count, &one.works, &one.card.Words, &one.card.Has, &one.card.Hidden)...)
		one.card.SetupHead = head.head()
		return one, err
	})
	if err != nil {
		return nil, fmt.Errorf("list setups: %w", err)
	}
	ids := []uuid.UUID{}
	for _, one := range found {
		ids = append(ids, one.works...)
	}
	shown, err := s.pages.Listed(ctx, ids, reader.covers())
	if err != nil {
		return nil, err
	}
	cards := make([]SetupCard, 0, len(found))
	for _, one := range found {
		works := make([]page.BrowseItem, 0, len(one.works))
		for _, id := range one.works {
			if work, public := shown[id]; public {
				works = append(works, work)
			}
		}
		one.card.Works = page.ToAPIBrowseWorks(works)
		cards = append(cards, one.card)
	}
	return cards, nil
}

func (s *Service) Listed(ctx context.Context) ([]SetupName, error) {
	rows, err := s.pool.Query(ctx, `
		select id, name from linked_setups where place = 'listed' order by published_at desc, id limit $1
	`, mostNames)
	if err != nil {
		return nil, fmt.Errorf("list public setups: %w", err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[SetupName])
	if err != nil {
		return nil, fmt.Errorf("list public setups: %w", err)
	}
	return found, nil
}

func (s *Service) Deleted(ctx context.Context, maker uuid.UUID) ([]DeletedSetup, error) {
	rows, err := s.pool.Query(ctx, `
		select setup.id, page.name, setup.deleted_at from setups setup
		  join setup_pages page on page.setup_id = setup.id and not page.live
		 where setup.maker_id = $1 and setup.deleted_at > $2 order by setup.deleted_at desc
	`, maker, s.now().Add(-recovery))
	if err != nil {
		return nil, fmt.Errorf("list deleted setups: %w", err)
	}
	found, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (DeletedSetup, error) {
		var one DeletedSetup
		err := row.Scan(&one.ID, &one.Name, &one.DeletedAt)
		one.RecoverableUntil = one.DeletedAt.Add(recovery)
		return one, err
	})
	if err != nil {
		return nil, fmt.Errorf("list deleted setups: %w", err)
	}
	return found, nil
}
