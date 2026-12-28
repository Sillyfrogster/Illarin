package media

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/google/uuid"
)

type emptyShelf struct {
	storage.Store
	kept chan error
}

func (emptyShelf) InternalImageSizeRedirect(context.Context, storage.ImageSizeID) (string, error) {
	return "", storage.ErrImageSizeNotFound
}

func (emptyShelf) Open(context.Context, uuid.UUID) (io.ReadCloser, error) {
	return io.NopCloser(strings.NewReader("")), nil
}

func (s emptyShelf) PutImageSize(ctx context.Context, _ storage.ImageSizeID, _ []byte) error {
	s.kept <- ctx.Err()
	return ctx.Err()
}

type slowRenderer struct {
	Renderer
	started, finish chan struct{}
}

func (r slowRenderer) Render(context.Context, io.Reader, string) (Rendered, error) {
	close(r.started)
	<-r.finish
	return Rendered{}, nil
}

func TestPictureIsMadeAfterItsVisitorLeaves(t *testing.T) {
	t.Parallel()
	store := emptyShelf{kept: make(chan error, 1)}
	renderer := slowRenderer{started: make(chan struct{}), finish: make(chan struct{})}
	ctx, leave := context.WithCancel(t.Context())
	left := make(chan error, 1)
	go func() {
		_, _, err := NewLibrary(store, renderer, 1).Serve(ctx, uuid.New(), [32]byte{}, "small")
		left <- err
	}()
	<-renderer.started
	leave()
	if err := <-left; !errors.Is(err, context.Canceled) {
		t.Fatalf("the visitor who left got %v", err)
	}
	close(renderer.finish)
	if err := <-store.kept; err != nil {
		t.Errorf("the picture others wait for stopped: %v", err)
	}
}
