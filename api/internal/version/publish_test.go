package version_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/format/preset"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/version"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestBundledLumiverseScriptsChangeThroughAJSONReplacement(t *testing.T) {
	t.Parallel()
	const initial = `{
		"schemaVersion":1,
		"name":"Scripted preset",
		"blocks":[{
			"id":"prompt","name":"Prompt","role":"system",
			"content":"Stay in character.","enabled":true
		}],
		"extensions":{"regex_scripts":[{
			"name":"Formatter","find_regex":"/before/g","replace_string":"after",
			"placement":["ai_output"],"target":["display"],"disabled":false
		}]}
	}`

	svc, pool := apitest.WorksWithRegistry(t, apitest.RegistryWith(t, preset.LumiverseModule{}))
	owner := apitest.Owner(t, svc, "bundled.scripts.update")
	created := apitest.UploadOne(t, svc, owner, "preset.json", []byte(initial))
	apitest.PublishImported(t, svc, owner, created)
	number := apitest.VersionNumber(t, pool, created.ID.String())

	replacement := strings.Replace(initial, "/before/g", "/updated/g", 1)
	operation := apitest.AddOriginalFile(t, svc, owner, created.ID, "preset.json", []byte(replacement))
	if operation.Status != upload.UploadSuccess {
		t.Fatalf("replacement = %+v, want success", operation)
	}
	working, err := apitest.Pages(svc).DraftedChanges(t.Context(), created.ID, &owner, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	scriptBlock := apitest.BlockFor(t, working.Blocks, block.PresetScripts)
	if len(scriptBlock.Elements) != 1 {
		t.Fatalf("script block elements = %d, want 1", len(scriptBlock.Elements))
	}
	scripts := scriptBlock.Elements[0].Content.(block.ScriptList).Scripts
	if len(scripts) != 1 || scripts[0].Find != "/updated/g" {
		t.Fatalf("working scripts = %+v", scripts)
	}
	updated, _, err := version.NewService(svc.Pool(), svc).PublishVersion(t.Context(), version.PublishRequest{
		OwnerID: owner, WorkID: created.ID, Summary: "Updated the bundled script",
	}, apitest.CurrentCandidate(t, svc, created.ID))
	if err != nil || !updated.ContentChanged {
		t.Fatalf("publish JSON replacement = %+v, %v", updated, err)
	}
	if got := apitest.VersionNumber(t, pool, created.ID.String()); got != number+1 {
		t.Fatalf("version number = %d, want %d", got, number+1)
	}
}

func recordedVersions(t *testing.T, pool *pgxpool.Pool, workID uuid.UUID) int {
	t.Helper()
	var count int
	if err := pool.QueryRow(context.Background(),
		`select count(*) from work_versions where work_id = $1`, workID).Scan(&count); err != nil {
		t.Fatalf("count the recorded versions: %v", err)
	}
	return count
}

func TestPublishingAVersionRecordsTheReviewedCandidateAndMovesTheNumber(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	ctx := context.Background()
	owner, id := apitest.PublishedWork(t, svc, "update.owner")
	var madeAt, kept any
	if err := pool.QueryRow(ctx, `select created_at, id from works where id = $1`, id).Scan(&madeAt, &kept); err != nil {
		t.Fatal(err)
	}
	number := apitest.VersionNumber(t, pool, id.String())
	apitest.SaveDescription(t, svc, owner, id, "Second description")

	recorded, _, err := version.NewService(svc.Pool(), svc).PublishVersion(ctx, version.PublishRequest{
		OwnerID: owner, WorkID: id, Summary: "Rewrote the description",
		Notes: "The longer explanation.", VersionLabel: "v2",
	}, apitest.CurrentCandidate(t, svc, id))
	if err != nil {
		t.Fatalf("publish the update: %v", err)
	}
	if recorded.Number != 2 || recorded.Summary != "Rewrote the description" ||
		recorded.Notes != "The longer explanation." || recorded.VersionLabel != "v2" ||
		!recorded.ContentChanged || recorded.RecordedAt.IsZero() {
		t.Fatalf("recorded update = %+v", recorded)
	}
	if got := apitest.VersionNumber(t, pool, id.String()); got != number+1 {
		t.Fatalf("version number = %d, want %d", got, number+1)
	}
	page, err := apitest.Pages(svc).Detail(ctx, id, nil, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	core := apitest.BlockFor(t, page.Blocks, "character_core")
	if core.Elements[0].Content.(block.Prose).Text != "Second description" {
		t.Fatal("readers still have the earlier description")
	}
	exported, err := apitest.Downloads(svc).OpenExport(ctx, id, nil, "test_opaque", nil)
	if err != nil || !strings.Contains(string(exported.Body), "Second description") {
		t.Fatalf("published download = %q, error = %v", exported.Body, err)
	}
	var stable bool
	err = pool.QueryRow(ctx, `select created_at = $2 and id = $3 from works where id = $1`,
		id, madeAt, kept).Scan(&stable)
	if err != nil || !stable {
		t.Fatalf("work identity stable = %v, error = %v", stable, err)
	}
	if got := apitest.VersionNumber(t, pool, id.String()); got != recorded.Number {
		t.Fatalf("the published version number is %d, want %d", got, recorded.Number)
	}
}

func TestAnUploadWaitingForADecisionRefusesPublicationAndKeepsThePublicWork(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	ctx := context.Background()
	owner, id := apitest.PublishedWork(t, svc, "waiting.owner")
	apitest.SaveDescription(t, svc, owner, id, "Second description")
	stored, err := svc.Store().Put(ctx, strings.NewReader("synthetic replacement upload"))
	if err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `
		insert into upload_operations (id, owner_id, blob_id, filename, status,
		    target_work_id, replacement_preview)
		values ($1, $2, $3, 'replacement.json', 'preview', $4, '{}'::jsonb)
	`, uuid.New(), owner, stored.ID, id)
	if err != nil {
		t.Fatal(err)
	}

	_, items, err := version.NewService(svc.Pool(), svc).PublishVersion(ctx, version.PublishRequest{
		OwnerID: owner, WorkID: id, Summary: "Rewrote the description",
	}, apitest.CurrentCandidate(t, svc, id))
	if !errors.Is(err, work.ErrPublishFloor) {
		t.Fatalf("publishing over a waiting upload = %v, want ErrPublishFloor", err)
	}
	for _, item := range items {
		if item.ID == "upload" && item.Met {
			t.Fatal("the waiting upload was reported as reviewed")
		}
	}
	if got := recordedVersions(t, pool, id); got != 1 {
		t.Fatalf("recorded versions = %d, want the published version alone", got)
	}
	page, err := apitest.Pages(svc).Detail(ctx, id, nil, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	core := apitest.BlockFor(t, page.Blocks, "character_core")
	if core.Elements[0].Content.(block.Prose).Text != "Published description" {
		t.Fatal("the refused publication reached readers")
	}
}

func TestSimultaneousPublicationRecordsOneVersion(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	ctx := context.Background()
	owner, id := apitest.PublishedWork(t, svc, "simultaneous.owner")
	apitest.SaveDescription(t, svc, owner, id, "Second description")
	working := apitest.CurrentCandidate(t, svc, id).Version

	results := make(chan error, 2)
	for range 2 {
		go func() {
			_, _, err := version.NewService(svc.Pool(), svc).PublishVersion(ctx, version.PublishRequest{
				OwnerID: owner, WorkID: id, Summary: "Rewrote the description",
			}, &work.Candidate{Version: working})
			results <- err
		}()
	}
	published := 0
	for range 2 {
		switch err := <-results; {
		case err == nil:
			published++
		case errors.Is(err, version.ErrNothingToPublish):
		default:
			var conflict *work.VersionConflict
			if !errors.As(err, &conflict) {
				t.Fatalf("second publication = %v, want a conflict", err)
			}
		}
	}
	if published != 1 {
		t.Fatalf("publications that succeeded = %d, want 1", published)
	}
	if got := recordedVersions(t, pool, id); got != 2 {
		t.Fatalf("recorded versions = %d, want 2", got)
	}
}
