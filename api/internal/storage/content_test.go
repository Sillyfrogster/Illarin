package storage

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
)

func newTestStore(t *testing.T) Store {
	t.Helper()
	store, err := NewStore(testdb.Connect(t), t.TempDir())
	if err != nil {
		t.Fatalf("NewStore: %v", err)
	}
	return store
}

func TestStoredBlobReadsBack(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	store, err := NewStore(testdb.Connect(t), root)
	if err != nil {
		t.Fatalf("NewStore: %v", err)
	}
	want := []byte{0x00, 0xff, 0x50, 0x4e, 0x47, 0x80}
	stored, err := store.Put(context.Background(), bytes.NewReader(want))
	if err != nil {
		t.Fatalf("Put: %v", err)
	}
	if stored.Digest != sha256.Sum256(want) || stored.ByteSize != int64(len(want)) {
		t.Errorf("stored = %+v", stored)
	}
	opened, err := store.Open(context.Background(), stored.ID)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer opened.Close()
	if got, err := io.ReadAll(opened); err != nil || !bytes.Equal(got, want) {
		t.Errorf("blob changed: got %x, %v, want %x", got, err, want)
	}

	encoded := hex.EncodeToString(stored.Digest[:])
	info, err := os.Stat(filepath.Join(root, "blobs", encoded[:2], encoded))
	if err != nil {
		t.Fatalf("stat blob: %v", err)
	}
	if got := info.Mode().Perm(); got != 0o644 {
		t.Fatalf("blob mode = %o, want 644 so nginx can read it", got)
	}
}

func TestSameBytesShareOneBlob(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)

	const writers = 8
	start := make(chan struct{})
	results := make(chan StoredBlob, writers)
	errors := make(chan error, writers)
	var ready sync.WaitGroup
	ready.Add(writers)
	for range writers {
		go func() {
			ready.Done()
			<-start
			stored, err := store.Put(context.Background(), bytes.NewReader([]byte("same bytes")))
			results <- stored
			errors <- err
		}()
	}
	ready.Wait()
	close(start)

	var first StoredBlob
	for range writers {
		if err := <-errors; err != nil {
			t.Fatalf("Put: %v", err)
		}
		stored := <-results
		if first.ID == [16]byte{} {
			first = stored
		} else if stored.ID != first.ID {
			t.Errorf("identical write returned blob %s, want %s", stored.ID, first.ID)
		}
	}

}

func TestReadRange(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	stored, err := store.Put(context.Background(), bytes.NewReader([]byte("0123456789")))
	if err != nil {
		t.Fatalf("Put: %v", err)
	}

	part, err := store.ReadRange(context.Background(), stored.ID, 3, 4)
	if err != nil {
		t.Fatalf("ReadRange: %v", err)
	}
	defer part.Close()

	got, err := io.ReadAll(part)
	if err != nil {
		t.Fatalf("read range: %v", err)
	}
	if string(got) != "3456" {
		t.Errorf("range = %q, want %q", got, "3456")
	}

	for _, outside := range [][2]int64{{3, 0}, {8, 3}, {10, 1}} {
		if _, err := store.ReadRange(context.Background(), stored.ID, outside[0], outside[1]); !errors.Is(err, ErrInvalidRange) {
			t.Errorf("range %v error = %v, want ErrInvalidRange", outside, err)
		}
	}
}

func TestClearingImageCacheKeepsSources(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	stored, err := store.Put(context.Background(), bytes.NewReader([]byte("source")))
	if err != nil {
		t.Fatalf("Put: %v", err)
	}
	id := ImageSizeID{SourceDigest: stored.Digest, Size: "detail", Version: 2}
	if err := store.PutImageSize(context.Background(), id, []byte("rendered")); err != nil {
		t.Fatalf("PutImageSize: %v", err)
	}

	opened, err := store.OpenImageSize(context.Background(), id)
	if err != nil {
		t.Fatalf("OpenImageSize: %v", err)
	}
	got, err := io.ReadAll(opened)
	opened.Close()
	if err != nil {
		t.Fatalf("read the image size: %v", err)
	}
	if string(got) != "rendered" {
		t.Errorf("image size = %q, want rendered", got)
	}

	redirect, err := store.InternalImageSizeRedirect(context.Background(), id)
	if err != nil || !strings.HasPrefix(redirect, "/_illarin/image-cache/") {
		t.Fatalf("redirect = %q, %v, want the internal image cache", redirect, err)
	}

	if err := store.ClearImageCache(context.Background()); err != nil {
		t.Fatalf("ClearImageCache: %v", err)
	}
	if _, err := store.InternalImageSizeRedirect(context.Background(), id); !errors.Is(err, ErrImageSizeNotFound) {
		t.Fatalf("missing image size error = %v, want ErrImageSizeNotFound", err)
	}
	if _, err := store.OpenImageSize(context.Background(), id); err == nil {
		t.Fatal("the image size still exists after clearing the cache")
	}
	source, err := store.Open(context.Background(), stored.ID)
	if err != nil {
		t.Fatalf("Open source after clearing the image cache: %v", err)
	}
	source.Close()
}

func TestSlowWriteBlocksNoOther(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	slow, sender := io.Pipe()
	stored := make(chan error, 1)
	go func() {
		_, err := store.Put(t.Context(), slow)
		stored <- err
	}()
	if _, err := sender.Write([]byte("first half, ")); err != nil {
		t.Fatalf("start the slow write: %v", err)
	}

	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	other := make(chan error, 1)
	go func() {
		_, err := store.Put(ctx, strings.NewReader("someone else's file"))
		other <- err
	}()
	select {
	case err := <-other:
		if err != nil {
			t.Errorf("the other write: %v", err)
		}
	case <-ctx.Done():
		t.Error("the other write waited for the slow one")
	}
	sender.Close()
	if err := <-stored; err != nil {
		t.Errorf("the slow write: %v", err)
	}
}
