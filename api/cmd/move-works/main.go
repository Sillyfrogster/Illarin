// Command move-works copies works from the old tables into the new ones and leaves the old ones alone
package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/modules"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type counts struct {
	works, versions, parts, sections, files int
}

func main() {
	if err := run(context.Background()); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context) error {
	pool, err := pgxpool.New(ctx, os.Getenv("DATABASE_URL"))
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer pool.Close()
	uploads := os.Getenv("UPLOADS_DIR")
	if uploads == "" {
		return errors.New("UPLOADS_DIR is not set")
	}
	store, err := storage.NewStore(pool, uploads)
	if err != nil {
		return err
	}
	registry, err := modules.Registry()
	if err != nil {
		return err
	}
	moved, err := move(ctx, pool, work.NewService(pool, registry, store), registry)
	if err != nil {
		return err
	}
	fmt.Printf("moved %d works, %d versions, %d parts, %d added sections and %d theme files\n",
		moved.works, moved.versions, moved.parts, moved.sections, moved.files)
	return nil
}

// move takes the works with nothing in the new tables, so running it again changes nothing
func move(ctx context.Context, pool *pgxpool.Pool, works *work.Service, registry *format.Registry) (counts, error) {
	rows, err := pool.Query(ctx, `
		select id, type from works
		 where draft_of(id) is null
		   and not exists (select from work_versions version join work_parts part on part.version_id = version.id
		                    where version.work_id = works.id)
		 order by created_at, id`)
	if err != nil {
		return counts{}, fmt.Errorf("list the works to move: %w", err)
	}
	type waiting struct {
		ID   uuid.UUID
		Type string
	}
	listed, err := pgx.CollectRows(rows, pgx.RowToStructByPos[waiting])
	if err != nil {
		return counts{}, fmt.Errorf("list the works to move: %w", err)
	}
	var moved counts
	for at, one := range listed {
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `set local illarin.updating_page = 'on'`); err != nil {
				return err
			}
			return moveWork(ctx, tx, works, one.ID, one.Type, &moved)
		})
		if err != nil {
			return counts{}, fmt.Errorf("work %d of %d: %w", at+1, len(listed), err)
		}
		moved.works++
	}
	_, err = summary.RecomputeStaleFormats(ctx, pool, registry)
	return moved, err
}

type oldPrompt struct {
	OwnerID   uuid.UUID `json:"owner_id"`
	SourceKey *string   `json:"source_key"`
	Payload   struct {
		Text string `json:"text"`
	} `json:"payload"`
}

type oldData struct {
	Owner     string    `json:"owner_type"`
	OwnerID   uuid.UUID `json:"owner_id"`
	Namespace string    `json:"namespace"`
	Payload   string    `json:"payload"`
}

type held struct {
	version uuid.UUID
	look    json.RawMessage
	blocks  []oldBlock
	kept    []oldData
	prompts []oldPrompt

	parts    []block.Block
	sections []any
	hidden   []string
}

// moveWork stores files before its transaction points at one, or storing a repeat waits forever
func moveWork(ctx context.Context, tx pgx.Tx, works *work.Service, id uuid.UUID, workType string, moved *counts) error {
	rows, err := tx.Query(ctx, `
		select id, look, payload -> 'blocks', payload -> 'preserved_data', private_prompts
		  from work_versions where work_id = $1 order by number
	`, id)
	if err != nil {
		return fmt.Errorf("read the old versions: %w", err)
	}
	versions, err := pgx.CollectRows(rows, readHeld)
	if err != nil {
		return fmt.Errorf("read an old version: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		update work_versions
		   set work_version = coalesce(payload ->> 'work_version', ''),
		       credited_author = coalesce(payload ->> 'credited_author', ''),
		       nickname = coalesce(payload ->> 'nickname', ''),
		       original_format = payload ->> 'original_format'
		 where work_id = $1
	`, id); err != nil {
		return fmt.Errorf("copy the old details: %w", err)
	}
	draft, err := startDraft(ctx, tx, id)
	if err != nil {
		return err
	}
	versions = append(versions, draft)
	var files []work.KeptFile
	for at := range versions {
		one := &versions[at]
		if one.parts, one.sections, one.hidden, err = split(workType, one.blocks); err != nil {
			return err
		}
		taken, err := works.TakeFiles(ctx, id, one.parts)
		if err != nil {
			return err
		}
		files = append(files, taken...)
	}
	if err := works.KeepFiles(ctx, tx, id, files); err != nil {
		return err
	}
	for _, one := range versions {
		if err := writeVersion(ctx, tx, one); err != nil {
			return err
		}
		moved.versions++
		moved.parts += len(block.Elements(one.parts))
		moved.sections += len(one.sections)
	}
	moved.files += len(files)
	return dropUnchangedDraft(ctx, tx, works, id)
}

func dropUnchangedDraft(ctx context.Context, tx pgx.Tx, works *work.Service, id uuid.UUID) error {
	var published bool
	if err := tx.QueryRow(ctx, `select published_version_id is not null from works where id = $1`, id).Scan(&published); err != nil {
		return fmt.Errorf("read the published version: %w", err)
	}
	if !published {
		return nil
	}
	changed, err := works.UnpublishedChanges(ctx, tx, id)
	if err != nil || changed {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from work_versions where id = draft_of($1)`, id); err != nil {
		return fmt.Errorf("drop an unchanged draft: %w", err)
	}
	return nil
}

func startDraft(ctx context.Context, tx pgx.Tx, id uuid.UUID) (held, error) {
	rows, err := tx.Query(ctx, `
		with draft as (
			insert into work_versions (work_id, name, blurb, tags, cover_media_id, is_nsfw, look, work_version,
			                           credited_author, nickname, original_format, original_file_id)
			select id, name, blurb, tags, cover_media_id, is_nsfw, look, work_version,
			       credited_author, nickname, original_format, original_file_id
			  from works where id = $1
			returning id, look
		), pictures as (
			insert into work_version_media (version_id, work_id, media_id)
			select draft.id, $1, media.id from draft, work_media media where media.work_id = $1 and media.is_current
		)
		select draft.id, draft.look,
		       (select jsonb_agg(jsonb_build_object('definition', definition, 'title', title, 'hidden', hidden,
		                                            'elements', elements) order by position)
		          from work_blocks where work_id = $1),
		       (select jsonb_agg(jsonb_build_object('owner_type', owner_type, 'owner_id', owner_id,
		                                            'namespace', namespace, 'payload', payload::text))
		          from work_preserved_data where work_id = $1),
		       (select jsonb_agg(jsonb_build_object('owner_id', owner_id, 'source_key', source_key, 'payload', payload))
		          from private_prompts where work_id = $1)
		  from draft
	`, id)
	if err != nil {
		return held{}, fmt.Errorf("start the draft: %w", err)
	}
	draft, err := pgx.CollectExactlyOneRow(rows, readHeld)
	if err != nil {
		return held{}, fmt.Errorf("start the draft: %w", err)
	}
	return draft, nil
}

func readHeld(row pgx.CollectableRow) (held, error) {
	var one held
	var blocks, kept, prompts []byte
	if err := row.Scan(&one.version, &one.look, &blocks, &kept, &prompts); err != nil {
		return held{}, err
	}
	for _, read := range []struct {
		from []byte
		into any
	}{{blocks, &one.blocks}, {kept, &one.kept}, {prompts, &one.prompts}} {
		if read.from == nil {
			continue
		}
		if err := json.Unmarshal(read.from, read.into); err != nil {
			return held{}, err
		}
	}
	return one, nil
}

func writeVersion(ctx context.Context, tx pgx.Tx, from held) error {
	if err := block.WriteParts(ctx, tx, "$1::uuid", from.version, from.parts); err != nil {
		return err
	}
	if len(from.sections) > 0 {
		look, err := work.AddSections(from.look, from.sections, from.hidden)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `update work_versions set look = $2 where id = $1`, from.version, look); err != nil {
			return fmt.Errorf("add the old sections to the page: %w", err)
		}
	}
	for _, one := range from.kept {
		if _, err := tx.Exec(ctx, `
			insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload) values ($1, $2, $3, $4, $5)
		`, from.version, one.Owner, one.OwnerID, one.Namespace, one.Payload); err != nil {
			return fmt.Errorf("move kept data: %w", err)
		}
	}
	for _, one := range from.prompts {
		if _, err := tx.Exec(ctx, `
			insert into work_private_prompts (version_id, prompt_id, text, source_key) values ($1, $2, $3, $4)
		`, from.version, one.OwnerID, one.Payload.Text, one.SourceKey); err != nil {
			return errors.New("move a private prompt: the database refused it")
		}
	}
	return nil
}
