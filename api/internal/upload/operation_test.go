package upload

import (
	"bytes"
	"context"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

type leasedModule struct {
	started chan struct{}
	release chan struct{}
	calls   atomic.Int32
}

func TestUnrecognisedImportFailsTerminallyAndReleasesItsBlobReference(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	ownerID := uuid.New()
	if _, err := pool.Exec(context.Background(),
		`insert into users (id, username) values ($1, 'expiry.owner')`, ownerID); err != nil {
		t.Fatalf("insert owner: %v", err)
	}
	blobs, err := storage.NewStore(pool, t.TempDir())
	if err != nil {
		t.Fatalf("storage: %v", err)
	}
	service := NewService(pool, work.NewService(pool, format.NewRegistry(), blobs))
	operation, err := service.AcceptUpload(context.Background(), UploadInput{
		OwnerID: ownerID, Filename: "mystery.bundle", File: bytes.NewReader([]byte("mystery")),
	})
	if err != nil {
		t.Fatalf("accept upload: %v", err)
	}
	if processed, err := service.ProcessNextUpload(context.Background()); err != nil || !processed {
		t.Fatalf("process upload = %v, %v; want true, nil", processed, err)
	}

	got, err := service.GetUpload(context.Background(), ownerID, operation.ID)
	if err != nil {
		t.Fatalf("GetUpload: %v", err)
	}
	if got.Status != UploadFailed || got.Failure == nil ||
		got.Failure.Reason != string(format.FailureUnsupportedFormat) {
		t.Fatalf("operation = %+v, want terminal unsupported_format", got)
	}
	var blobReferences int
	if err := pool.QueryRow(context.Background(), `
		select count(*) from upload_operations where id = $1 and blob_id is not null
	`, operation.ID).Scan(&blobReferences); err != nil {
		t.Fatalf("count references: %v", err)
	}
	if blobReferences != 0 {
		t.Fatalf("failed upload blob references = %d, want 0", blobReferences)
	}
}

func (*leasedModule) ID() string { return "leased" }
func (*leasedModule) Declaration() format.Declaration {
	return testReaderDeclaration("leased", "character")
}
func (*leasedModule) Match(file format.Inspection) (format.Match, bool) {
	if len(file.Payloads) == 0 {
		return format.Match{}, false
	}
	return format.CompatibilityMatch(file.Payloads[0]), true
}
func (m *leasedModule) Parse(context.Context, format.Inspection, format.Match) (format.Parsed, error) {
	if m.calls.Add(1) == 1 {
		close(m.started)
		<-m.release
	}
	return format.Parsed{Type: "character", Format: "leased"}, nil
}

func TestSlowUploadKeepsItsLeaseAndExpiredLeaseRetries(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	ownerID := uuid.New()
	if _, err := pool.Exec(context.Background(),
		`insert into users (id, username) values ($1, 'lease.owner')`, ownerID); err != nil {
		t.Fatalf("insert owner: %v", err)
	}
	blobs, err := storage.NewStore(pool, t.TempDir())
	if err != nil {
		t.Fatalf("storage: %v", err)
	}
	module := &leasedModule{started: make(chan struct{}), release: make(chan struct{})}
	registry := format.NewRegistry()
	if err := registry.Register(module); err != nil {
		t.Fatalf("register module: %v", err)
	}
	settings := work.DefaultUploadSettings()
	service := NewService(pool, work.NewServiceWithUploadSettings(pool, registry, blobs, settings))
	name := "Leased card"
	_, err = service.AcceptUpload(context.Background(), UploadInput{
		OwnerID: ownerID, Filename: "leased.json", File: bytes.NewReader([]byte(`{"value":true}`)),
		Name: &name, Visibility: work.VisibilityListed,
	})
	if err != nil {
		t.Fatalf("accept upload: %v", err)
	}
	var clock atomic.Value
	clock.Store(time.Now().Add(time.Second))
	service.now = func() time.Time { return clock.Load().(time.Time) }

	firstDone := make(chan error, 1)
	go func() {
		_, processErr := service.ProcessNextUpload(context.Background())
		firstDone <- processErr
	}()
	<-module.started

	clock.Store(clock.Load().(time.Time).Add(time.Minute))
	if processed, err := service.ProcessNextUpload(context.Background()); err != nil || processed {
		t.Fatalf("slow upload was leased again = %v, %v", processed, err)
	}
	clock.Store(clock.Load().(time.Time).Add(settings.LeaseDuration))
	if processed, err := service.ProcessNextUpload(context.Background()); err != nil || !processed {
		t.Fatalf("second process = %v, %v; want true, nil", processed, err)
	}
	close(module.release)
	if err := <-firstDone; err != nil {
		t.Fatalf("stale worker finalization: %v", err)
	}

	for _, table := range []string{"works", "work_original_files"} {
		var count int
		if err := pool.QueryRow(context.Background(), "select count(*) from "+table).Scan(&count); err != nil {
			t.Fatalf("count %s: %v", table, err)
		}
		if count != 1 {
			t.Errorf("%s count = %d, want 1", table, count)
		}
	}
	var status string
	if err := pool.QueryRow(context.Background(),
		`select status from upload_operations`).Scan(&status); err != nil {
		t.Fatalf("read operation: %v", err)
	}
	if status != "success" {
		t.Errorf("operation status = %q, want success", status)
	}
}
