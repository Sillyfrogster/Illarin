package apitest

import (
	"bytes"
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/block/edit"
	"github.com/Sillyfrogster/Illarin/api/internal/download"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Works gives a test the shared service over a fresh database and blob store
func Works(t *testing.T) (*work.Service, *pgxpool.Pool) {
	t.Helper()
	return WorksWithRegistry(t, RegistryWith(t, OpaqueModule{}))
}

func WorksWithRegistry(t *testing.T, registry *format.Registry) (*work.Service, *pgxpool.Pool) {
	t.Helper()
	pool := testdb.Connect(t)
	return WorksOver(t, pool, registry), pool
}

// WorksOver gives a test the shared service over a database it already has
func WorksOver(t *testing.T, pool *pgxpool.Pool, registry *format.Registry) *work.Service {
	t.Helper()
	blob, err := storage.NewStore(pool, t.TempDir())
	if err != nil {
		t.Fatalf("storage: %v", err)
	}
	return work.NewService(pool, registry, blob)
}

func RegistryWith(t *testing.T, modules ...format.Module) *format.Registry {
	t.Helper()
	registry := format.NewRegistry()
	for _, module := range modules {
		if err := registry.Register(module); err != nil {
			t.Fatalf("register %q: %v", module.ID(), err)
		}
	}
	return registry
}

func Pages(works *work.Service) *page.Service {
	return page.NewService(works.Pool(), works)
}

func Blocks(works *work.Service) *edit.Service {
	return edit.NewService(works.Pool(), works)
}

func Downloads(works *work.Service) *download.Service {
	return download.NewService(works.Pool(), works)
}

// StartedDraft makes an owner and an empty character draft
func StartedDraft(t *testing.T, works *work.Service) (uuid.UUID, uuid.UUID) {
	t.Helper()
	owner := uuid.New()
	return owner, EmptyDraft(t, works, owner, "character")
}

// EmptyDraft writes a draft with nothing in it, which no reader of files can make
func EmptyDraft(t *testing.T, works *work.Service, owner uuid.UUID, workType string) uuid.UUID {
	t.Helper()
	blocks, err := block.Place(workType, nil)
	if err != nil {
		t.Fatalf("place an empty %s: %v", workType, err)
	}
	draft := work.Work{
		ID: uuid.New(), Type: workType, Tags: []string{},
		Visibility: work.VisibilityListed, Lifecycle: work.LifecycleDraft,
	}
	err = pgx.BeginFunc(t.Context(), works.Pool(), func(tx pgx.Tx) error {
		if _, err := work.InsertWork(t.Context(), tx, draft, owner, nil); err != nil {
			return err
		}
		if err := block.SaveDraft(t.Context(), tx, draft.ID, blocks); err != nil {
			return err
		}
		return summary.Write(t.Context(), tx, works.Registry(), draft.ID)
	})
	if err != nil {
		t.Fatalf("write an empty %s: %v", workType, err)
	}
	return draft.ID
}

// CurrentCandidate reads the drafted changes version a change must present
func CurrentCandidate(t *testing.T, works *work.Service, id uuid.UUID) *work.Candidate {
	t.Helper()
	var candidate work.Candidate
	if err := works.Pool().QueryRow(context.Background(),
		`select drafted_changes_version from works where id = $1`, id,
	).Scan(&candidate.Version); err != nil {
		t.Fatalf("read the drafted changes version: %v", err)
	}
	return &candidate
}

func PartOf(t *testing.T, blocks []block.Block, role block.Role) block.Element {
	t.Helper()
	for _, element := range block.Elements(blocks) {
		if element.Role == role {
			return element
		}
	}
	t.Fatalf("no %s part", role)
	return block.Element{}
}

func WritePart(t *testing.T, works *work.Service, owner, draft uuid.UUID, role block.Role, content block.Content) {
	t.Helper()
	written, err := json.Marshal(content)
	if err != nil {
		t.Fatalf("write %s: %v", role, err)
	}
	if _, err := Blocks(works).SavePart(
		context.Background(), owner, draft, role, edit.PartUpdate{Content: written}, CurrentCandidate(t, works, draft),
	); err != nil {
		t.Fatalf("save %s: %v", role, err)
	}
}

func SaveDescription(t *testing.T, works *work.Service, owner, draft uuid.UUID, text string) {
	t.Helper()
	WritePart(t, works, owner, draft, block.RoleDescription, block.Prose{Text: text})
}

func SaveGreeting(t *testing.T, works *work.Service, owner, draft uuid.UUID, text string) {
	t.Helper()
	WritePart(t, works, owner, draft, block.RoleGreetings, block.TextSet{
		Texts: []block.TextItem{{ID: block.NewItemID(), Text: text}},
	})
}

// Cleanup cleans up blobs the way the server's background job does
func Cleanup(works *work.Service) *storage.Cleanup {
	return storage.NewCleanup(works.Pool(), works.Store())
}

// EraseFile blocks one stored file and deletes its bytes, the way erasing a work does
func EraseFile(t *testing.T, works *work.Service, blobID uuid.UUID) {
	t.Helper()
	if err := pgx.BeginFunc(t.Context(), works.Pool(), func(tx pgx.Tx) error {
		return storage.Block(t.Context(), tx, []uuid.UUID{blobID}, "erase_work", uuid.New())
	}); err != nil {
		t.Fatalf("block a file: %v", err)
	}
	if err := Cleanup(works).DeleteBlocked(t.Context()); err != nil {
		t.Fatalf("delete a blocked file: %v", err)
	}
}

// CleanupAt cleans up on a clock the test moves
func CleanupAt(works *work.Service, now func() time.Time) *storage.Cleanup {
	return storage.NewCleanupWithClock(works.Pool(), works.Store(), now)
}

// Owner makes an account that can own a work
func Owner(t *testing.T, works *work.Service, handle string) uuid.UUID {
	t.Helper()
	ownerID := uuid.New()
	if _, err := works.Pool().Exec(context.Background(),
		`insert into users (id, username) values ($1, $2)`, ownerID, handle,
	); err != nil {
		t.Fatalf("insert owner: %v", err)
	}
	return ownerID
}

// PublishedWork makes an owner and a published character with a description and a greeting
func PublishedWork(t *testing.T, works *work.Service, handle string) (uuid.UUID, uuid.UUID) {
	t.Helper()
	owner := Owner(t, works, handle)
	id := EmptyDraft(t, works, owner, "character")
	SaveDescription(t, works, owner, id, "Published description")
	SaveGreeting(t, works, owner, id, "Published greeting")
	nsfw := false
	pages := Pages(works)
	if err := pages.SetDetails(context.Background(), page.Details{
		OwnerID: owner, WorkID: id, Name: "Published name", IsNSFW: &nsfw,
	}, CurrentCandidate(t, works, id)); err != nil {
		t.Fatalf("save the header: %v", err)
	}
	if _, err := pages.Publish(context.Background(), owner, id, CurrentCandidate(t, works, id), nil); err != nil {
		t.Fatalf("publish the asset: %v", err)
	}
	return owner, id
}

// UploadOne reads one file in and returns the work it made
func UploadOne(t *testing.T, works *work.Service, ownerID uuid.UUID, filename string, file []byte) work.Work {
	t.Helper()
	uploads := Uploads(works)
	operation, err := uploads.AcceptUpload(context.Background(), upload.UploadInput{
		OwnerID: ownerID, Filename: filename, File: bytes.NewReader(file),
	})
	if err != nil {
		t.Fatalf("AcceptUpload: %v", err)
	}
	if processed, err := uploads.ProcessNextUpload(context.Background()); err != nil || !processed {
		t.Fatalf("ProcessNextUpload = %v, %v; want true, nil", processed, err)
	}
	operation, err = uploads.GetUpload(context.Background(), ownerID, operation.ID)
	if err != nil {
		t.Fatalf("GetUpload: %v", err)
	}
	if operation.Work == nil {
		t.Fatalf("upload did not create an asset: %+v", operation)
	}
	return *operation.Work
}

// PublishImported gives an imported work a name and publishes it
func PublishImported(t *testing.T, svc *work.Service, ownerID uuid.UUID, created work.Work) {
	t.Helper()
	name := created.Name
	if name == "" {
		name = "Test asset"
	}
	PublishAs(t, svc, ownerID, created.ID, name, false, nil)
}

// PublishAs names a draft and publishes it to whoever the visibility lets in
func PublishAs(
	t *testing.T,
	works *work.Service,
	ownerID, workID uuid.UUID,
	name string,
	isNSFW bool,
	visibility *work.Visibility,
) {
	t.Helper()
	pages := Pages(works)
	if err := pages.SetDetails(context.Background(), page.Details{
		OwnerID: ownerID, WorkID: workID, Name: name, IsNSFW: &isNSFW,
	}, CurrentCandidate(t, works, workID)); err != nil {
		t.Fatalf("name the draft: %v", err)
	}
	if _, err := pages.Publish(
		context.Background(), ownerID, workID, CurrentCandidate(t, works, workID), visibility,
	); err != nil {
		t.Fatalf("publish the draft: %v", err)
	}
}

// AddOriginalFile uploads a replacement file and takes it all the way to a saved original file
func AddOriginalFile(
	t *testing.T,
	works *work.Service,
	ownerID, workID uuid.UUID,
	filename string,
	file []byte,
) upload.Operation {
	t.Helper()
	uploads := Uploads(works)
	ctx := context.Background()
	operation, err := uploads.AcceptOriginalFile(ctx, upload.OriginalFileInput{
		OwnerID: ownerID, WorkID: workID, Filename: filename, File: bytes.NewReader(file),
	}, CurrentCandidate(t, works, workID))
	if err != nil {
		t.Fatalf("AcceptOriginalFile: %v", err)
	}
	if processed, err := uploads.ProcessNextUpload(ctx); err != nil || !processed {
		t.Fatalf("ProcessNextUpload = %v, %v; want true, nil", processed, err)
	}
	got, err := uploads.GetUpload(ctx, ownerID, operation.ID)
	if err != nil {
		t.Fatalf("GetUpload: %v", err)
	}
	if got.Status == upload.UploadPreview {
		got, err = uploads.AcceptReplacement(
			ctx, ownerID, workID, operation.ID,
			CurrentCandidate(t, works, workID), nil, false,
		)
		if err != nil {
			t.Fatalf("AcceptReplacement: %v", err)
		}
	}
	return got
}
