package image_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPublishedImageIsServed(t *testing.T) {
	t.Parallel()
	r, session, works, pool := harness.NewVerifiedUploadRouterWithPool(t, format.NewRegistry())
	metadata := apitest.ExampleMetadata("Theme with screenshots")
	metadata["_keepDraft"] = true
	metadata["filename"] = "theme.lumitheme"
	created := apitest.UploadAndFinish(t, r, session, works, metadata, []byte("theme"))
	workID := apitest.WorkIDFromUpload(t, created)

	added := apitest.Send(t, r, apitest.Authorized(apitest.MediaUploadRequest(
		t, workID, "gallery", apitest.PNG(t, 1200, 600),
	), session))
	if added.Code != http.StatusCreated {
		t.Fatalf("add media status = %d, want 201: %s", added.Code, added.Body.String())
	}
	var media struct {
		ID               string `json:"id"`
		WorkID           string `json:"workId"`
		Role             string `json:"role"`
		Width            int    `json:"width"`
		Height           int    `json:"height"`
		ImageSizeVersion uint32 `json:"imageSizeVersion"`
	}
	if err := json.Unmarshal(added.Body.Bytes(), &media); err != nil {
		t.Fatalf("decode media response: %v", err)
	}
	if media.ID == "" || media.WorkID != workID {
		t.Fatalf("media response = %+v", media)
	}
	if media.Role != "gallery" || media.Width != 1200 || media.Height != 600 {
		t.Fatalf("media response = %+v", media)
	}
	if got := apitest.PublishWork(t, r, session, workID); got.Code != http.StatusOK {
		t.Fatalf("publish media: %d %s", got.Code, got.Body.String())
	}

	listed := apitest.Send(t, r, httptest.NewRequest(
		http.MethodGet, "/v1/works/"+workID+"/media", nil,
	))
	if listed.Code != http.StatusOK {
		t.Fatalf("list media status = %d, want 200: %s", listed.Code, listed.Body.String())
	}
	var mediaList struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
	}
	if err := json.Unmarshal(listed.Body.Bytes(), &mediaList); err != nil {
		t.Fatalf("decode media list: %v", err)
	}
	if len(mediaList.Items) != 1 || mediaList.Items[0].ID != media.ID {
		t.Fatalf("media list = %+v, want %s", mediaList.Items, media.ID)
	}

	// files downloaded before the version went up still hold this address
	sizeURL := "/media/" + media.ID + "/grid/2"
	size := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, sizeURL, nil))
	if size.Code != http.StatusOK {
		t.Fatalf("media status = %d, want 200: %s", size.Code, size.Body.String())
	}
	if got := size.Header().Get("Cache-Control"); got != "public, max-age=31536000, immutable" {
		t.Errorf("Cache-Control = %q", got)
	}
	if got := size.Header().Get("Content-Type"); got != "image/jpeg" {
		t.Errorf("Content-Type = %q, want image/jpeg", got)
	}
	if got := size.Header().Get("Content-Disposition"); got != "inline" {
		t.Errorf("Content-Disposition = %q, want inline", got)
	}
	if got := size.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("X-Content-Type-Options = %q, want nosniff", got)
	}
	if got := size.Header().Get("X-Accel-Redirect"); !strings.HasPrefix(got, "/_illarin/image-cache/") {
		t.Errorf("X-Accel-Redirect = %q, want internal image cache path", got)
	}
	if size.Body.Len() != 0 {
		t.Errorf("Go wrote %d media bytes instead of handing off to nginx", size.Body.Len())
	}
	preview := apitest.Send(t, r, httptest.NewRequest(
		http.MethodGet, "/media/"+media.ID+"/og/2", nil,
	))
	if preview.Code != http.StatusOK {
		t.Fatalf("og preview status = %d, want 200: %s", preview.Code, preview.Body.String())
	}
	if preview.Header().Get("X-Accel-Redirect") == size.Header().Get("X-Accel-Redirect") {
		t.Fatal("composed og preview reused the grid size")
	}
	var recorded int
	if err := pool.QueryRow(context.Background(), `select count(*) from download_records`).Scan(&recorded); err != nil {
		t.Fatalf("count download records: %v", err)
	}
	if recorded != 0 {
		t.Fatalf("media handoffs wrote %d download records", recorded)
	}

	if _, err := pool.Exec(context.Background(), `
		update works
		   set taken_down_at = now(), taken_down_by = owner_id, taken_down_reason = 'Review'
		 where id = $1
	`, workID); err != nil {
		t.Fatalf("take down work: %v", err)
	}
	if got := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, sizeURL, nil)); got.Code != http.StatusNotFound {
		t.Fatalf("taken-down media status = %d, want 404", got.Code)
	}
	request := httptest.NewRequest(http.MethodGet, sizeURL, nil)
	request.AddCookie(session)
	kept := apitest.Send(t, r, request)
	if got := kept.Header().Get("Cache-Control"); kept.Code != http.StatusOK || got != "private, no-store" {
		t.Fatalf("owner's taken-down media = %d, Cache-Control %q", kept.Code, got)
	}
}

func TestFullDiskStopsNewImageSizes(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	r, session, works, pool := harness.NewVerifiedUploadRouterWithStoreFactory(
		t, format.NewRegistry(), work.DefaultUploadSettings(),
		func(pool *pgxpool.Pool) (storage.Store, error) {
			return storage.NewStore(pool, root)
		},
	)
	metadata := apitest.ExampleMetadata("Theme with one image")
	metadata["_keepDraft"] = true
	created := apitest.UploadAndFinish(
		t, r, session, works, metadata, []byte("theme"),
	)
	workID := apitest.WorkIDFromUpload(t, created)
	added := apitest.Send(t, r, apitest.Authorized(apitest.MediaUploadRequest(
		t, workID, "gallery", apitest.PNG(t, 120, 60),
	), session))
	if added.Code != http.StatusCreated {
		t.Fatalf("add media status = %d, want 201: %s", added.Code, added.Body.String())
	}
	var media struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(added.Body.Bytes(), &media); err != nil {
		t.Fatalf("decode media: %v", err)
	}

	if got := apitest.PublishWork(t, r, session, workID); got.Code != http.StatusOK {
		t.Fatalf("publish media: %d", got.Code)
	}

	unlimited, err := storage.NewStore(pool, root)
	if err != nil {
		t.Fatalf("open unlimited store: %v", err)
	}
	if err := unlimited.ClearImageCache(context.Background()); err != nil {
		t.Fatalf("clear the image cache: %v", err)
	}
	var digestBytes []byte
	if err := pool.QueryRow(context.Background(), `
		select blob.sha256
		  from work_media media
		  join blobs blob on blob.id = media.blob_id
		 where media.id = $1
	`, media.ID).Scan(&digestBytes); err != nil {
		t.Fatalf("read media digest: %v", err)
	}
	var digest [32]byte
	copy(digest[:], digestBytes)
	disposable := storage.ImageSizeID{SourceDigest: digest, Size: "old", Version: 1}
	if err := unlimited.PutImageSize(context.Background(), disposable, []byte("old cache")); err != nil {
		t.Fatalf("seed a disposable image size: %v", err)
	}

	limited, err := storage.NewStoreWithCapacity(pool, root, storage.Capacity{
		FreeSpaceReserveBytes: int64(^uint64(0) >> 1),
		MaximumBlobWriteBytes: 1,
	})
	if err != nil {
		t.Fatalf("open limited store: %v", err)
	}
	limitedWorks := work.NewServiceWithUploadSettings(
		pool, format.NewRegistry(), limited, work.DefaultUploadSettings(),
	)
	handlers := apitest.NewServicesOver(pool, limited, limitedWorks, &apitest.VerificationOutbox{}, nil)
	limitedRouter := harness.RegisterRouter(t, handlers, api.DefaultDeadlines())

	response := apitest.Send(t, limitedRouter, httptest.NewRequest(
		http.MethodGet, "/media/"+media.ID+"/grid/2", nil,
	))

	if response.Code != http.StatusServiceUnavailable {
		t.Fatalf("media status = %d, want 503: %s", response.Code, response.Body.String())
	}
	if _, err := limited.OpenImageSize(context.Background(), disposable); !errors.Is(err, storage.ErrImageSizeNotFound) {
		t.Fatalf("disposable image size survived low space: %v", err)
	}
}

func TestImageCannotPassStorageCap(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	var blobs storage.Store
	r, session, works, pool := harness.NewVerifiedUploadRouterWithStoreFactory(
		t, format.NewRegistry(), work.DefaultUploadSettings(),
		func(pool *pgxpool.Pool) (storage.Store, error) {
			var err error
			blobs, err = storage.NewStore(pool, root)
			return blobs, err
		},
	)
	source := []byte("theme")
	created := apitest.UploadAndFinish(
		t, r, session, works, apitest.ExampleMetadata("Theme at its cap"), source,
	)
	workID := apitest.WorkIDFromUpload(t, created)
	mediaBytes := apitest.PNG(t, 120, 60)

	settings := work.DefaultUploadSettings()
	settings.AccountStorageCapBytes = int64(len(source) + len(mediaBytes) - 1)
	limitedWorks := work.NewServiceWithUploadSettings(
		pool, format.NewRegistry(), blobs, settings,
	)
	handlers := apitest.NewServicesOver(pool, blobs, limitedWorks, &apitest.VerificationOutbox{}, nil)
	limitedRouter := harness.RegisterRouter(t, handlers, api.DefaultDeadlines())

	response := apitest.Send(t, limitedRouter, apitest.Authorized(
		apitest.MediaUploadRequest(t, workID, "gallery", mediaBytes), session,
	))

	if response.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("add media status = %d, want 413: %s", response.Code, response.Body.String())
	}
	var mediaCount int
	if err := pool.QueryRow(context.Background(), `select count(*) from work_media`).Scan(&mediaCount); err != nil {
		t.Fatalf("count media: %v", err)
	}
	if mediaCount != 0 {
		t.Fatalf("over-cap upload recorded %d media rows", mediaCount)
	}
}

func TestPictureOutOfNotesIsRemoved(t *testing.T) {
	t.Parallel()
	r, session, works, pool := harness.NewCharacterUploadRouterWithPool(t)
	workID := apitest.UploadedCharacterID(t, r, session, works, `{"spec":"chara_card_v2","spec_version":"2.0","data":{"name":"Ana","description":"Keeps bees."}}`)
	var ids [3]string
	for at := range ids {
		added := apitest.Send(t, r, apitest.Authorized(apitest.MediaUploadRequest(
			t, workID, "notes", apitest.PNG(t, 96+at, 96)), session))
		var media struct {
			ID string `json:"id"`
		}
		if err := json.Unmarshal(added.Body.Bytes(), &media); err != nil || media.ID == "" {
			t.Fatalf("add a picture = %d: %s", added.Code, added.Body.String())
		}
		ids[at] = media.ID
	}
	if _, err := pool.Exec(t.Context(), `update work_versions set creator_notes = $2 where id = draft_of($1)`,
		workID, "![](/media/"+ids[0]+"/detail/3)"); err != nil {
		t.Fatal(err)
	}
	otherID := apitest.UploadedCharacterID(t, r, session, works, `{"spec":"chara_card_v2","spec_version":"2.0","data":{"name":"Bea","description":"Keeps moths."}}`)
	if _, err := pool.Exec(t.Context(), `update work_versions set creator_notes = $2 where id = draft_of($1)`,
		otherID, "![](/media/"+ids[1]+"/detail/3)"); err != nil {
		t.Fatal(err)
	}
	stored := func() []string {
		rows, err := pool.Query(t.Context(), `select id::text from work_media where work_id = $1 and role = 'notes'`, workID)
		if err != nil {
			t.Fatal(err)
		}
		found, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			t.Fatal(err)
		}
		return found
	}
	if _, err := apitest.CleanupAt(works, time.Now).Cleanup(t.Context()); err != nil || len(stored()) != 3 {
		t.Fatalf("kept %v, %v; want all three on the same day", stored(), err)
	}
	tomorrow := func() time.Time { return time.Now().Add(25 * time.Hour) }
	if _, err := apitest.CleanupAt(works, tomorrow).Cleanup(t.Context()); err != nil {
		t.Fatal(err)
	}
	if left := stored(); len(left) != 2 || slices.Contains(left, ids[2]) {
		t.Errorf("kept %v, want all but %s", left, ids[2])
	}
}
