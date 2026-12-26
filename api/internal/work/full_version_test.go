package work_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func versionExec(t *testing.T, pool *pgxpool.Pool, sql string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatal(err)
	}
}

func startWork(t *testing.T, pool *pgxpool.Pool, workType string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	versionExec(t, pool, `insert into works (id, type, lifecycle) values ($1, $2, 'published')`, id, workType)
	versionExec(t, pool, `insert into work_versions (work_id, name) values ($1, 'Recorded')`, id)
	return id
}

func TestVersionImagesCannotChange(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	ctx := context.Background()
	id, other, mediaID := startWork(t, pool, "character"), startWork(t, pool, "character"), uuid.New()
	stored, err := svc.Store().Put(ctx, strings.NewReader("synthetic historical image"))
	if err != nil {
		t.Fatal(err)
	}
	versionExec(t, pool, `insert into work_media (id, work_id, role, width, height, blob_id)
		values ($1, $2, 'avatar', 12, 34, $3)`, mediaID, id, stored.ID)
	versionExec(t, pool, `update work_versions set cover_media_id = $2 where id = draft_of($1)`, id, mediaID)
	versionExec(t, pool, `select publish_draft($1, null, null, null)`, id)
	versionExec(t, pool, `update work_versions set cover_media_id = null where id = draft_of($1)`, id)
	for _, sql := range []string{
		`update work_media set width = 99 where id = $1`,
		`update work_media set blob_id = null where id = $1`,
		`delete from work_media where id = $1`,
	} {
		if _, err := pool.Exec(ctx, sql, mediaID); err == nil {
			t.Fatalf("historical media mutation succeeded: %s", sql)
		}
	}
	if _, err := pool.Exec(ctx, `update works set published_version_id =
		(select published_version_id from works where id = $1) where id = $2`, id, other); err == nil {
		t.Fatal("another work selected the version")
	}
	if _, err := pool.Exec(ctx, `update work_version_media set work_id = $2 where media_id = $1`, mediaID, other); err == nil {
		t.Fatal("historical media reference changed ownership")
	}
	now := time.Now().Add(48 * time.Hour)
	cleanup := apitest.CleanupAt(svc, func() time.Time { return now })
	if _, err := cleanup.Cleanup(ctx); err != nil {
		t.Fatal(err)
	}
	now = now.Add(48 * time.Hour)
	if _, err := cleanup.Cleanup(ctx); err != nil {
		t.Fatal(err)
	}
	var retained bool
	if err := pool.QueryRow(ctx, `select exists(select 1 from work_version_media r
		join work_media m on m.id = r.media_id join blobs b on b.id = m.blob_id
		where r.work_id = $1 and m.id = $2 and m.width = 12 and m.height = 34)`, id, mediaID).Scan(&retained); err != nil || !retained {
		t.Fatalf("historical media retained = %v, error = %v", retained, err)
	}
}

func TestFirstPublishMakesVersion(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	owner, draft := apitest.StartedDraft(t, svc)
	apitest.SaveDescription(t, svc, owner, draft, "Original description")
	apitest.SaveGreeting(t, svc, owner, draft, "Original greeting")
	nsfw := false
	if err := apitest.Pages(svc).SetDetails(context.Background(), page.Details{
		OwnerID: owner, WorkID: draft, Name: "First publication", IsNSFW: &nsfw,
	}, apitest.CurrentCandidate(t, svc, draft)); err != nil {
		t.Fatal(err)
	}
	if _, err := apitest.Pages(svc).Publish(context.Background(), owner, draft, apitest.CurrentCandidate(t, svc, draft), nil); err != nil {
		t.Fatal(err)
	}
	var captured bool
	err := pool.QueryRow(context.Background(), `select exists(select 1 from works a
		join work_versions s on s.id = a.published_version_id and s.work_id = a.id
		where a.id = $1 and a.lifecycle = 'published' and s.number = 1
		and s.name = 'First publication'
		and s.recorded_at = a.updated_at)`, draft).Scan(&captured)
	if err != nil || !captured {
		t.Fatalf("first publication captured = %v, error = %v", captured, err)
	}
}

func TestFailedPublishChangesNothing(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	owner, draft := apitest.StartedDraft(t, svc)
	apitest.SaveDescription(t, svc, owner, draft, "Description")
	apitest.SaveGreeting(t, svc, owner, draft, "Greeting")
	nsfw := false
	if err := apitest.Pages(svc).SetDetails(context.Background(), page.Details{OwnerID: owner, WorkID: draft, Name: "Candidate", IsNSFW: &nsfw}, apitest.CurrentCandidate(t, svc, draft)); err != nil {
		t.Fatal(err)
	}
	other, media := startWork(t, pool, "character"), uuid.New()
	versionExec(t, pool, `insert into work_media (id, work_id, role, width, height) values ($1, $2, 'avatar', 1, 1)`, media, other)
	versionExec(t, pool, `update work_versions set cover_media_id = $2 where id = draft_of($1)`, draft, media)
	if _, err := apitest.Pages(svc).Publish(context.Background(), owner, draft, apitest.CurrentCandidate(t, svc, draft), nil); err == nil {
		t.Fatal("publication accepted another work's private media")
	}
	var private bool
	err := pool.QueryRow(context.Background(), `select lifecycle = 'draft' and published_version_id is null
		and not exists(select 1 from work_versions where work_id = $1 and number is not null) from works where id = $1`, draft).Scan(&private)
	if err != nil || !private {
		t.Fatalf("failed publication rolled back = %v, error = %v", private, err)
	}
}

func TestErasedImageLeavesHistory(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	ctx := context.Background()
	id, mediaID := startWork(t, pool, "character"), uuid.New()
	content := "synthetic image to purge"
	stored, err := svc.Store().Put(ctx, strings.NewReader(content))
	if err != nil {
		t.Fatal(err)
	}
	versionExec(t, pool, `insert into work_media (id, work_id, role, width, height, blob_id)
		values ($1, $2, 'avatar', 1, 1, $3)`, mediaID, id, stored.ID)
	versionExec(t, pool, `update work_versions set cover_media_id = $2 where id = draft_of($1)`, id, mediaID)
	versionExec(t, pool, `select publish_draft($1, null, null, null)`, id)
	apitest.EraseFile(t, svc, stored.ID)
	var removed bool
	err = pool.QueryRow(ctx, `select blob_id is null and not exists(select 1 from blobs where id = $2)
		from work_media where id = $1`, mediaID, stored.ID).Scan(&removed)
	if err != nil || !removed {
		t.Fatalf("historical bytes purged = %v, error = %v", removed, err)
	}
	versionExec(t, pool, `delete from works where id = $1`, id)
	var count int
	if err := pool.QueryRow(ctx, `select count(*) from work_versions where work_id = $1`, id).Scan(&count); err != nil || count != 0 {
		t.Fatalf("orphan versions = %d, error = %v", count, err)
	}
}

func TestVersionKeepsPartImages(t *testing.T) {
	t.Parallel()
	_, pool := apitest.Works(t)
	id, media := startWork(t, pool, "character"), uuid.New()
	versionExec(t, pool, `insert into work_media (id, work_id, role, width, height)
		values ($1, $2, 'gallery', 10, 20)`, media, id)
	versionExec(t, pool, `insert into work_parts (version_id, role, id, type, shape, content)
		values (draft_of($1), 'gallery', gen_random_uuid(), 'image_set', 1,
		jsonb_build_object('images', jsonb_build_array(jsonb_build_object('mediaId', $2::text))))`, id, media)
	versionExec(t, pool, `select publish_draft($1, null, null, null)`, id)
	var retained bool
	err := pool.QueryRow(context.Background(), `select exists(select 1 from work_version_media
		where version_id = shown_of($1) and media_id = $2)`, id, media).Scan(&retained)
	if err != nil || !retained {
		t.Fatalf("a part's image retained = %v, error = %v", retained, err)
	}
}

func TestVersionCannotBeRewritten(t *testing.T) {
	t.Parallel()
	_, pool := apitest.Works(t)
	id, promptID := startWork(t, pool, "preset"), uuid.New()
	versionExec(t, pool, `update work_versions set blurb = 'Original blurb', tags = '{one,two}', is_nsfw = false,
		work_version = 'v free text', credited_author = 'Original author', nickname = 'Original nickname',
		original_format = 'test-preset', creator_notes = 'Original notes', look = '{"added": []}'
		where id = draft_of($1)`, id)
	versionExec(t, pool, `insert into work_parts (version_id, role, id, type, shape, hidden, content)
		values (draft_of($1), 'prompt_nudges', gen_random_uuid(), 'text_set', 1, true, '{"texts":[]}')`, id)
	opaque := `{ "z": 1, "a":2, "z": 3 }`
	versionExec(t, pool, `insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
		values (draft_of($1), 'asset', $1, 'test.opaque', $2::json)`, id, opaque)
	versionExec(t, pool, `with policy as (insert into private_prompt_apps (work_id, app) values ($1, 'lumiverse'))
		insert into work_private_prompts (version_id, prompt_id, text, source_key)
		values (draft_of($1), $2, 'Private original', 'original-key')`, id, promptID)
	versionExec(t, pool, `select publish_draft($1, null, null, null)`, id)
	versionExec(t, pool, `select start_draft($1)`, id)
	versionExec(t, pool, `update work_versions set name = 'Edited', blurb = 'Edited', tags = '{}', look = '{}'
		where id = draft_of($1)`, id)
	versionExec(t, pool, `delete from work_parts where version_id = draft_of($1)`, id)
	versionExec(t, pool, `delete from work_kept_data where version_id = draft_of($1)`, id)
	versionExec(t, pool, `with policy as (delete from private_prompt_apps where work_id = $1)
		delete from work_private_prompts where version_id = draft_of($1)`, id)
	var retained bool
	err := pool.QueryRow(context.Background(), `select
		name = 'Recorded' and blurb = 'Original blurb' and tags = '{one,two}' and not is_nsfw
		and work_version = 'v free text' and credited_author = 'Original author'
		and nickname = 'Original nickname' and original_format = 'test-preset'
		and creator_notes = 'Original notes' and look = '{"added": []}'
		and (select hidden and content = '{"texts":[]}' from work_parts where version_id = v.id)
		and (select payload::text = $2 from work_kept_data where version_id = v.id)
		and (select text = 'Private original' and source_key = 'original-key' from work_private_prompts where version_id = v.id)
		from work_versions v where work_id = $1 and number = 1`, id, opaque).Scan(&retained)
	if err != nil || !retained {
		t.Fatalf("exact content retained = %v, error = %v", retained, err)
	}
	for _, sql := range []string{
		`update work_versions set name = 'Changed' where id = shown_of($1)`,
		`update work_versions set number = 2 where id = shown_of($1)`,
		`delete from work_versions where id = shown_of($1)`,
		`update work_parts set content = '{}' where version_id = shown_of($1)`,
		`delete from work_kept_data where version_id = shown_of($1)`,
		`update work_private_prompts set text = '' where version_id = shown_of($1)`,
	} {
		if _, err := pool.Exec(context.Background(), sql, id); err == nil {
			t.Fatalf("version mutation succeeded: %s", sql)
		}
	}
}

func TestLookFollowsNewCardPicture(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	id := startWork(t, pool, "character")
	addFile := func(number int, contents string) uuid.UUID {
		t.Helper()
		stored, err := svc.Store().Put(t.Context(), strings.NewReader(contents))
		if err != nil {
			t.Fatal(err)
		}
		picture := uuid.New()
		if err := pgx.BeginFunc(t.Context(), pool, func(tx pgx.Tx) error {
			_, err := work.RecordOriginalFile(t.Context(), tx, work.OriginalFile{
				WorkID: id, Number: number, BlobID: stored.ID, MediaType: "image/png", Format: "test", Filename: "card.png",
				Media: []work.PreparedMedia{{ID: picture, BlobID: stored.ID, Role: work.MediaAvatar, Width: 10, Height: 20}},
			})
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return picture
	}
	first := addFile(1, "the first synthetic card")
	versionExec(t, pool, `update work_versions set look = jsonb_build_object('greetings', jsonb_build_object('one', $2::text))
		where id = draft_of($1)`, id, first)
	second := addFile(2, "the second synthetic card")
	var shown string
	if err := pool.QueryRow(t.Context(), `select look #>> '{greetings,one}' from work_versions where id = draft_of($1)`, id).Scan(&shown); err != nil {
		t.Fatal(err)
	}
	if shown != second.String() {
		t.Fatalf("the greeting shows %s, want the new card's picture %s", shown, second)
	}
}
