// Command move-works brings works, posts and pictures on other sites into the new storage
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"

	"github.com/Sillyfrogster/Illarin/api/internal/config"
	"github.com/Sillyfrogster/Illarin/api/internal/download"
	"github.com/Sillyfrogster/Illarin/api/internal/format/modules"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/outside"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/postgres"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type counts struct {
	works, versions, parts, pictures, prompts, sections, files int
	// downloads were written the same before and after, and unwritten ones failed both times
	downloads, unwritten int
}

func (c counts) report() string {
	if c.works == 0 {
		return "Every work has been moved already."
	}
	said := fmt.Sprintf("Moved %d works: %d versions and drafts, %d parts, %d pictures, %d private prompts, %d added sections and %d theme files.\n",
		c.works, c.versions, c.parts, c.pictures, c.prompts, c.sections, c.files)
	said += fmt.Sprintf("All %d downloads are the same as before.", c.downloads)
	if c.unwritten > 0 {
		said += fmt.Sprintf(" %d more can't be written, and couldn't be before.", c.unwritten)
	}
	return said
}

func main() {
	offline := flag.Bool("offline", false, "count the pictures on other sites without asking for them")
	flag.Parse()
	if err := run(context.Background(), *offline); err != nil {
		log.Fatalf("The move stopped: %v", err)
	}
}

func run(ctx context.Context, offline bool) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	cfg.Database.IdleTransactionTimeout = 0
	pool, err := postgres.NewPool(ctx, cfg.Database)
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer pool.Close()
	store, err := storage.NewStore(pool, cfg.UploadsDir)
	if err != nil {
		return err
	}
	registry, err := modules.Registry()
	if err != nil {
		return err
	}
	works := work.NewServiceForSite(pool, registry, store, cfg.ProbeLimits, cfg.SiteURL, 0, 0)

	moved, err := move(ctx, pool, works)
	if err != nil {
		return err
	}
	fmt.Println(moved.report())

	posts, err := movePosts(ctx, pool)
	if err != nil {
		return fmt.Errorf("write the posts as Markdown: %w", err)
	}
	fmt.Printf("Wrote %d posts, drafts and older versions of them as Markdown.\n", posts)

	pictures := outsidePictures{
		pool: pool, works: works, site: cfg.SiteURL, limit: cfg.MaxUploadBytes, offline: offline,
		read:    outside.NewPictures().Read,
		library: mediaproc.NewLibrary(store, mediaproc.NewProcessor(mediaproc.DefaultLimits()), 1),
	}
	if err := pictures.copyAll(ctx); err != nil {
		return err
	}
	fmt.Println(pictures.report())
	fmt.Println("Everything passed.")
	return nil
}

// unmoved finds versions with an old part or section and nothing in its new place
const unmoved = `
	select from work_versions version
	 where version.work_id = works.id
	   and not exists (select from work_parts where version_id = version.id)
	   and (jsonb_path_exists(payload, '$.blocks[*].elements[*] ? (@.role != "" && @.role != "creator_notes")')
	        or version.creator_notes = '' and not version.look ? 'added'
	           and jsonb_path_exists(payload, '$.blocks[*].elements[*].content ?
	                                 (@.text != "" || exists(@.texts[*]) || exists(@.links[*]) || exists(@.fields[*]))'))`

// move can't go by the stamp alone, since a site started before it stamps published versions too
func move(ctx context.Context, pool *pgxpool.Pool, works *work.Service) (counts, error) {
	rows, err := pool.Query(ctx, `
		select id, type from works
		 where draft_of(id) is null
		   and not exists (select from work_versions version join work_parts part on part.version_id = version.id
		                    where version.work_id = works.id)
		   and (exists (`+unmoved+`)
		        or not exists (select from work_versions version
		                        where version.work_id = works.id and version.formats_stamp <> ''))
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
	run := mover{works: works, downloads: download.NewService(pool, works)}
	for at, one := range listed {
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `set local illarin.updating_page = 'on'`); err != nil {
				return err
			}
			return run.moveWork(ctx, tx, one.ID, one.Type)
		})
		if err != nil {
			return counts{}, fmt.Errorf("work %d of %d, oldest first: %w", at+1, len(listed), err)
		}
		run.moved.works++
	}
	var left int
	if err := pool.QueryRow(ctx, `select count(*) from works where working_of(id) is null or exists (`+unmoved+`)`).Scan(&left); err != nil {
		return counts{}, fmt.Errorf("look for works left behind: %w", err)
	}
	if left > 0 {
		return counts{}, fmt.Errorf("%d works were left behind", left)
	}
	_, err = summary.RecomputeStaleFormats(ctx, pool, works.Registry())
	return run.moved, err
}

type mover struct {
	works     *work.Service
	downloads *download.Service
	moved     counts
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

type old struct {
	id           uuid.UUID
	number       int
	shown        bool
	workType     string
	format       string
	originalFile *uuid.UUID
	about        work.VersionMetadata
	blocks       []oldBlock
	kept         []oldData
	prompts      []oldPrompt
	pictures     []uuid.UUID
}

const oldVersions = `
	select version.id, version.number, version.id is not distinct from work.published_version_id, work.type,
	       coalesce(payload ->> 'original_format', ''), version.original_file_id,
	       payload ->> 'name', payload ->> 'blurb',
	       array(select jsonb_array_elements_text(payload -> 'tags')), (payload ->> 'is_nsfw')::boolean,
	       coalesce(payload ->> 'credited_author', ''), coalesce(payload ->> 'nickname', ''),
	       coalesce(payload ->> 'work_version', ''), (payload ->> 'cover_media_id')::uuid, version.look,
	       payload -> 'blocks', payload -> 'preserved_data', private_prompts,
	       array(select media_id from work_version_media where version_id = version.id)
	  from work_versions version join works work on work.id = version.work_id
	 where version.work_id = $1 and version.number is not null order by version.number`

const oldDraft = `
	select draft_of(id), 0, true, type, coalesce(original_format, ''), original_file_id,
	       name, blurb, tags, is_nsfw, credited_author, nickname, work_version, cover_media_id, look,
	       (select jsonb_agg(jsonb_build_object('definition', definition, 'title', title, 'hidden', hidden,
	                                            'elements', elements) order by position)
	          from work_blocks where work_id = works.id),
	       (select jsonb_agg(jsonb_build_object('owner_type', owner_type, 'owner_id', owner_id,
	                                            'namespace', namespace, 'payload', payload::text))
	          from work_preserved_data where work_id = works.id),
	       (select jsonb_agg(jsonb_build_object('owner_id', owner_id, 'source_key', source_key, 'payload', payload))
	          from private_prompts where work_id = works.id),
	       array(select id from work_media where work_id = works.id and is_current)
	  from works where id = $1`

// moveWork stores files before its transaction points at one, or storing a repeat waits forever
func (m *mover) moveWork(ctx context.Context, tx pgx.Tx, id uuid.UUID, workType string) error {
	if err := startVersions(ctx, tx, id); err != nil {
		return err
	}
	var versions []old
	for _, query := range []string{oldVersions, oldDraft} {
		rows, err := tx.Query(ctx, query, id)
		if err != nil {
			return fmt.Errorf("read the old versions: %w", err)
		}
		read, err := pgx.CollectRows(rows, readOld)
		if err != nil {
			return fmt.Errorf("read an old version: %w", err)
		}
		versions = append(versions, read...)
	}
	waiting, err := takeShelf(ctx, tx, id)
	if err != nil {
		return err
	}
	pages := make([]page, len(versions))
	var files []work.KeptFile
	for at, one := range versions {
		if pages[at], err = split(workType, one.blocks); err != nil {
			return err
		}
		if one.shown {
			pages[at].add(waiting)
		}
		taken, err := m.works.TakeFiles(ctx, id, pages[at].parts)
		if err != nil {
			return err
		}
		files = append(files, taken...)
	}
	if err := m.works.KeepFiles(ctx, tx, id, files); err != nil {
		return err
	}
	for at, one := range versions {
		if err := writeVersion(ctx, tx, id, one, pages[at]); err != nil {
			return err
		}
		if err := m.compare(ctx, tx, id, one, pages[at]); err != nil {
			if one.number == 0 {
				return fmt.Errorf("what its owner edits: %w", err)
			}
			return fmt.Errorf("version %d: %w", one.number, err)
		}
	}
	m.moved.files += len(files)
	return dropUnchangedDraft(ctx, tx, m.works, id)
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

func startVersions(ctx context.Context, tx pgx.Tx, id uuid.UUID) error {
	if _, err := tx.Exec(ctx, `
		update work_versions
		   set work_version = coalesce(payload ->> 'work_version', ''),
		       credited_author = coalesce(payload ->> 'credited_author', ''),
		       nickname = coalesce(payload ->> 'nickname', ''),
		       original_format = payload ->> 'original_format',
		       formats_stamp = 'moved'
		 where work_id = $1
	`, id); err != nil {
		return fmt.Errorf("copy the old details: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		with draft as (
			insert into work_versions (work_id, name, blurb, tags, cover_media_id, is_nsfw, look, work_version,
			                           credited_author, nickname, original_format, original_file_id, formats_stamp)
			select id, name, blurb, tags, cover_media_id, is_nsfw, look, work_version,
			       credited_author, nickname, original_format, original_file_id, 'moved'
			  from works where id = $1
			returning id
		)
		insert into work_version_media (version_id, work_id, media_id)
		select draft.id, $1, media.id from draft, work_media media where media.work_id = $1 and media.is_current
	`, id); err != nil {
		return fmt.Errorf("start the draft: %w", err)
	}
	return nil
}

func readOld(row pgx.CollectableRow) (old, error) {
	var one old
	var blocks, kept, prompts []byte
	about := &one.about
	if err := row.Scan(&one.id, &one.number, &one.shown, &one.workType, &one.format, &one.originalFile,
		&about.Name, &about.Blurb, &about.Tags, &about.IsNSFW, &about.CreditedAuthor, &about.Nickname,
		&about.WorkVersion, &about.Cover, &about.Look, &blocks, &kept, &prompts, &one.pictures); err != nil {
		return old{}, err
	}
	for _, read := range []struct {
		from []byte
		into any
	}{{blocks, &one.blocks}, {kept, &one.kept}, {prompts, &one.prompts}} {
		if read.from == nil {
			continue
		}
		if err := json.Unmarshal(read.from, read.into); err != nil {
			return old{}, err
		}
	}
	return one, nil
}

func writeVersion(ctx context.Context, tx pgx.Tx, workID uuid.UUID, from old, to page) error {
	if err := part.WriteParts(ctx, tx, "$1::uuid", from.id, to.parts); err != nil {
		return err
	}
	if len(to.sections)+len(to.hidden) > 0 {
		look, err := work.AddSections(from.about.Look, to.sections, to.hidden)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `update work_versions set look = $2 where id = $1`, from.id, look); err != nil {
			return fmt.Errorf("add the old sections to the page: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `
		insert into work_version_media (version_id, work_id, media_id) select $1, $2, unnest($3::uuid[]) on conflict do nothing
	`, from.id, workID, to.pictures); err != nil {
		return fmt.Errorf("add the pictures of the old sections: %w", err)
	}
	for _, one := range from.kept {
		if _, err := tx.Exec(ctx, `
			insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload) values ($1, $2, $3, $4, $5)
		`, from.id, one.Owner, one.OwnerID, one.Namespace, one.Payload); err != nil {
			return fmt.Errorf("move kept data: %w", err)
		}
	}
	for _, one := range from.prompts {
		if _, err := tx.Exec(ctx, `
			insert into work_private_prompts (version_id, prompt_id, text, source_key) values ($1, $2, $3, $4)
		`, from.id, one.OwnerID, one.Payload.Text, one.SourceKey); err != nil {
			return errors.New("move a private prompt: the database refused it")
		}
	}
	return nil
}
