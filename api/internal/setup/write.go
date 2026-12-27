package setup

import (
	"context"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type fieldError struct{ field, message string }

func (e fieldError) Error() string { return e.message }

// a page is saved mid-typing, trailing spaces included
func cleanText(field, raw string, most int) (string, error) {
	text := strings.Map(func(char rune) rune {
		if char != '\n' && unicode.IsControl(char) {
			return -1
		}
		return char
	}, raw)
	if utf8.RuneCountInString(text) > most {
		return "", fieldError{field, fmt.Sprintf("Keep the %s to %d characters or fewer.", field, most)}
	}
	return text, nil
}

func cleanPage(sent SetupPage) (SetupPage, error) {
	var err error
	if sent.Name, err = cleanText("name", sent.Name, nameLimit); err != nil {
		return sent, err
	}
	if sent.Note, err = cleanText("note", sent.Note, wordsLimit); err != nil {
		return sent, err
	}
	if len(sent.Items) > mostWorks {
		return sent, ErrFull
	}
	seen := map[uuid.UUID]bool{}
	for at, item := range sent.Items {
		if seen[item.Work] {
			return sent, fieldError{"items", "The same work is in there twice."}
		}
		seen[item.Work] = true
		if sent.Items[at].Words, err = cleanText("words", item.Words, wordsLimit); err != nil {
			return sent, err
		}
	}
	return sent, nil
}

func (s *Service) Create(ctx context.Context, maker uuid.UUID, sent SetupPage) (uuid.UUID, error) {
	written, err := cleanPage(sent)
	if err != nil {
		return uuid.Nil, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("begin a new setup: %w", err)
	}
	defer tx.Rollback(ctx)
	var id uuid.UUID
	if err := tx.QueryRow(ctx, `insert into setups (maker_id) values ($1) returning id`, maker).Scan(&id); err != nil {
		return uuid.Nil, fmt.Errorf("start a setup: %w", err)
	}
	if _, err := tx.Exec(ctx, `insert into setup_pages (setup_id, live) values ($1, false)`, id); err != nil {
		return uuid.Nil, fmt.Errorf("start a setup's page: %w", err)
	}
	if err := writePage(ctx, tx, id, written, nil); err != nil {
		return uuid.Nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("commit a new setup: %w", err)
	}
	return id, nil
}

func (s *Service) Save(ctx context.Context, maker, id uuid.UUID, sent SaveSetupRequest) error {
	written, err := cleanPage(sent.SetupPage)
	if err != nil {
		return err
	}
	return s.change(ctx, maker, id, func(tx pgx.Tx) error { return writePage(ctx, tx, id, written, sent.Removed) })
}

// keeps works that another tab added
func writePage(ctx context.Context, tx pgx.Tx, id uuid.UUID, written SetupPage, removed []uuid.UUID) error {
	works, words := make([]uuid.UUID, len(written.Items)), make([]string, len(written.Items))
	for at, item := range written.Items {
		works[at], words[at] = item.Work, item.Words
	}
	if _, err := tx.Exec(ctx, `
		update setup_pages set name = $2, note = $3 where setup_id = $1 and not live
	`, id, written.Name, written.Note); err != nil {
		return fmt.Errorf("save a setup's page: %w", err)
	}
	kept, err := tx.Exec(ctx, `
		with sent as (
			select work_id, words, position from unnest($2::uuid[], $3::text[]) with ordinality sent (work_id, words, position)
		), named as (
			select sent.*, coalesce(work.name, held.work_name) as work_name, coalesce(work.type, held.work_type) as work_type
			  from sent
			  left join listed_works work on work.id = sent.work_id
			  left join lateral (
				select work_name, work_type from setup_items
				 where setup_id = $1 and work_id = sent.work_id order by live limit 1
			  ) held on true
		)
		insert into setup_items (setup_id, live, position, work_id, work_name, work_type, words)
		select $1, false, position, work_id, work_name, work_type, words from named where work_name is not null
		on conflict (setup_id, live, work_id) do update
		   set position = excluded.position, words = excluded.words, work_name = excluded.work_name
	`, id, works, words)
	if err != nil {
		return fmt.Errorf("save the works of a setup: %w", err)
	}
	if kept.RowsAffected() != int64(len(works)) {
		return ErrWorkNotThere
	}
	if _, err := tx.Exec(ctx, `
		delete from setup_items where setup_id = $1 and not live and work_id = any($2) and work_id <> all($3)
	`, id, removed, works); err != nil {
		return fmt.Errorf("take works out of a setup: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		update setup_items set position = position + $3 where setup_id = $1 and not live and work_id <> all($2)
	`, id, works, len(works)); err != nil {
		return fmt.Errorf("keep the works added elsewhere: %w", err)
	}
	var held int
	if err := tx.QueryRow(ctx, `select count(*) from setup_items where setup_id = $1 and not live`, id).Scan(&held); err != nil {
		return fmt.Errorf("count the works of a setup: %w", err)
	}
	if held > mostWorks {
		return ErrFull
	}
	return nil
}

func (s *Service) Add(ctx context.Context, maker, id, work uuid.UUID) error {
	return s.change(ctx, maker, id, func(tx pgx.Tx) error {
		var held int
		var has bool
		if err := tx.QueryRow(ctx, `
			select count(*), coalesce(bool_or(work_id = $2), false) from setup_items where setup_id = $1 and not live
		`, id, work).Scan(&held, &has); err != nil {
			return fmt.Errorf("count the works of a setup: %w", err)
		}
		if has {
			return nil
		}
		if held >= mostWorks {
			return ErrFull
		}
		added, err := tx.Exec(ctx, `
			insert into setup_items (setup_id, live, position, work_id, work_name, work_type)
			select $1, false, (select coalesce(max(position), 0) + 1 from setup_items where setup_id = $1 and not live), id, name, type
			  from listed_works where id = $2
		`, id, work)
		if err != nil {
			return fmt.Errorf("add a work to a setup: %w", err)
		}
		if added.RowsAffected() == 0 {
			return ErrWorkNotThere
		}
		return nil
	})
}

// only the first publish needs two public works
func (s *Service) Publish(ctx context.Context, maker, id uuid.UUID, place SetupPlace) error {
	if err := checkPlace(place); err != nil {
		return err
	}
	return s.change(ctx, maker, id, func(tx pgx.Tx) error {
		published, err := tx.Exec(ctx, `
			update setups setup set place = case when place = 'draft' then $2 else place end, published_at = coalesce(published_at, now())
			 where id = $1
			   and exists (select from setup_pages where setup_id = $1 and not live and btrim(name, E' \n') <> '')
			   and $3 <= (select count(*) from setup_items item where item.setup_id = $1 and not item.live
			                 and (setup.place <> 'draft' or item.work_id in (select id from listed_works)))
		`, id, place, leastWorks)
		if err != nil {
			return fmt.Errorf("publish a setup: %w", err)
		}
		if published.RowsAffected() == 0 {
			return ErrTooFew
		}
		if err := copyPage(ctx, tx, id, true); err != nil {
			return err
		}
		return TellCreators(ctx, tx, maker, id)
	})
}

func checkPlace(place SetupPlace) error {
	if place != SetupPlaceListed && place != SetupPlaceUnlisted {
		return fieldError{"place", "Choose public or unlisted."}
	}
	return nil
}

func (s *Service) SetPlace(ctx context.Context, maker, id uuid.UUID, place SetupPlace) error {
	if err := checkPlace(place); err != nil {
		return err
	}
	return s.change(ctx, maker, id, func(tx pgx.Tx) error {
		moved, err := tx.Exec(ctx, `update setups set place = $2 where id = $1 and place <> 'draft'`, id, place)
		if err != nil {
			return fmt.Errorf("change who can find a setup: %w", err)
		}
		if moved.RowsAffected() == 0 {
			return ErrNotFound
		}
		return TellCreators(ctx, tx, maker, id)
	})
}

func (s *Service) Discard(ctx context.Context, maker, id uuid.UUID) error {
	return s.change(ctx, maker, id, func(tx pgx.Tx) error {
		var published bool
		if err := tx.QueryRow(ctx, `select place <> 'draft' from setups where id = $1`, id).Scan(&published); err != nil {
			return fmt.Errorf("read whether a setup is published: %w", err)
		}
		if !published {
			return ErrNotFound
		}
		return copyPage(ctx, tx, id, false)
	})
}

// true copies the edits over the live page, false the reverse
func copyPage(ctx context.Context, tx pgx.Tx, id uuid.UUID, live bool) error {
	for _, step := range []string{
		`delete from setup_pages where setup_id = $1 and live = $2`,
		`insert into setup_pages (setup_id, live, name, note)
		 select setup_id, $2, name, note from setup_pages where setup_id = $1 and live <> $2`,
		`insert into setup_items (setup_id, live, position, work_id, work_name, work_type, words)
		 select setup_id, $2, position, work_id, work_name, work_type, words from setup_items where setup_id = $1 and live <> $2`,
	} {
		if _, err := tx.Exec(ctx, step, id, live); err != nil {
			return fmt.Errorf("copy a setup's page: %w", err)
		}
	}
	return nil
}

func TellCreators(ctx context.Context, tx pgx.Tx, maker, id uuid.UUID) error {
	rows, err := tx.Query(ctx, `
		with told as (
			insert into setup_works_told (setup_id, work_id)
			select setup.id, work.id
			  from linked_setups setup
			  join setup_items item on item.setup_id = setup.id and item.live
			  join listed_works work on work.id = item.work_id
			 where setup.id = $1 and setup.place = 'listed' and work.owner_id <> setup.maker_id
			on conflict do nothing
			returning work_id
		)
		select work.id, work.owner_id, work.name from told join listed_works work on work.id = told.work_id
	`, id)
	if err != nil {
		return fmt.Errorf("find whose works are new in a setup: %w", err)
	}
	type used struct {
		Work, Owner uuid.UUID
		Name        string
	}
	works, err := pgx.CollectRows(rows, pgx.RowToStructByPos[used])
	if err != nil {
		return fmt.Errorf("find whose works are new in a setup: %w", err)
	}
	for _, one := range works {
		if err := notify.Record(ctx, tx, notify.Event{
			Type: notify.WorkInSetup, Account: &one.Owner, Work: &one.Work, Setup: &id, By: &maker,
			Words: notify.Words{WorkName: one.Name},
		}); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) Delete(ctx context.Context, maker, id uuid.UUID) error {
	return s.change(ctx, maker, id, func(tx pgx.Tx) error {
		deleted, err := tx.Exec(ctx, `update setups set deleted_at = $2 where id = $1 and taken_down_at is null`, id, s.now())
		if err != nil {
			return fmt.Errorf("delete a setup: %w", err)
		}
		if deleted.RowsAffected() == 0 {
			return ErrFrozen
		}
		return nil
	})
}

func (s *Service) Restore(ctx context.Context, maker, id uuid.UUID) error {
	restored, err := s.pool.Exec(ctx, `
		update setups set deleted_at = null where id = $1 and maker_id = $2 and deleted_at > $3
	`, id, maker, s.now().Add(-recovery))
	if err != nil {
		return fmt.Errorf("restore a setup: %w", err)
	}
	if restored.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Service) Hide(ctx context.Context, creator, work, id uuid.UUID, hidden bool) error {
	change := `
		with mine as (select id from works where id = $1 and owner_id = $3), gone as (
			delete from setups_hidden_on_works where work_id in (select id from mine) and setup_id = $2
		) select count(*) from mine`
	if hidden {
		change = `
		with mine as (
			select work.id from works work join setup_items item on item.work_id = work.id and item.live and item.setup_id = $2
			 where work.id = $1 and work.owner_id = $3
		), put as (
			insert into setups_hidden_on_works (setup_id, work_id) select $2, id from mine on conflict do nothing
		) select count(*) from mine`
	}
	return s.onOwnWork(ctx, change, work, id, creator)
}

func (s *Service) TurnOff(ctx context.Context, creator, work uuid.UUID, off bool) error {
	change := `delete from works_without_setups where work_id in (select id from mine)`
	if off {
		change = `insert into works_without_setups (work_id) select id from mine on conflict do nothing`
	}
	return s.onOwnWork(ctx, `
		with mine as (select id from works where id = $1 and owner_id = $2), changed as (`+change+`)
		select count(*) from mine`, work, creator)
}

func (s *Service) onOwnWork(ctx context.Context, change string, values ...any) error {
	var mine int
	if err := s.pool.QueryRow(ctx, change, values...).Scan(&mine); err != nil {
		return fmt.Errorf("change which setups a work's page shows: %w", err)
	}
	if mine == 0 {
		return ErrNotFound
	}
	return nil
}
