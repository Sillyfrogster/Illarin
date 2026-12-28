package work_test

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/url"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

func privateMediaQuery(svc *work.Service, id uuid.UUID, key string) string {
	signed, _ := url.Parse(svc.ImageAddress(id, "grid", false, true))
	return signed.Query().Get(key)
}

func TestBlurredSignatureOpensClear(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	ownerID := apitest.Owner(t, svc, "media.owner")
	created := apitest.UploadOne(t, svc, ownerID, "theme.bin", []byte("theme"))
	added, err := svc.AddMedia(context.Background(), work.AddMediaInput{
		OwnerID: ownerID, WorkID: created.ID, Role: work.MediaGallery,
		File: bytes.NewReader(testPNG(t, 32, 18, color.White)),
	}, apitest.CurrentCandidate(t, svc, created.ID))
	if err != nil {
		t.Fatalf("AddMedia: %v", err)
	}
	signed, err := url.Parse(svc.ImageAddress(added.ID, "grid", true, true))
	if err != nil {
		t.Fatalf("read the address: %v", err)
	}
	for _, size := range []string{"grid", "grid_blurred"} {
		if _, err := svc.ImageSize(context.Background(), work.MediaRequest{
			MediaID: added.ID, ViewerID: &ownerID, Size: size, Version: mediaproc.ImageSizeVersion,
			Expires: signed.Query().Get("expires"), Signature: signed.Query().Get("signature"),
		}); err != nil {
			t.Errorf("open %s: %v", size, err)
		}
	}
}

func TestNewCoverGetsNewID(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	ownerID := apitest.Owner(t, svc, "media.owner")
	created := apitest.UploadOne(t, svc, ownerID, "theme.bin", []byte("theme"))
	first, err := svc.AddMedia(context.Background(), work.AddMediaInput{
		OwnerID: ownerID, WorkID: created.ID, Role: work.MediaAvatar,
		File: bytes.NewReader(testPNG(t, 20, 10, color.Black)),
	}, apitest.CurrentCandidate(t, svc, created.ID))
	if err != nil {
		t.Fatalf("Add first media: %v", err)
	}
	second, err := svc.AddMedia(context.Background(), work.AddMediaInput{
		OwnerID: ownerID, WorkID: created.ID, Role: work.MediaAvatar,
		File: bytes.NewReader(testPNG(t, 30, 15, color.White)),
	}, apitest.CurrentCandidate(t, svc, created.ID))
	if err != nil {
		t.Fatalf("Add replacement media: %v", err)
	}
	if first.ID == second.ID {
		t.Fatal("replacement reused the old media id")
	}
	if first.Width != 20 || first.Height != 10 {
		t.Fatalf("first media mutated to %dx%d", first.Width, first.Height)
	}
	var coverID uuid.UUID
	if err := svc.Pool().QueryRow(context.Background(),
		`select cover_media_id from drafted_works where id = $1`, created.ID,
	).Scan(&coverID); err != nil {
		t.Fatalf("read cover: %v", err)
	}
	if coverID != second.ID {
		t.Fatalf("cover = %s, want replacement %s", coverID, second.ID)
	}
}

func TestMissingImageSizeIsRemade(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	ownerID := apitest.Owner(t, svc, "media.owner")
	created := apitest.UploadOne(t, svc, ownerID, "theme.bin", []byte("theme"))
	added, err := svc.AddMedia(context.Background(), work.AddMediaInput{
		OwnerID: ownerID, WorkID: created.ID, Role: work.MediaGallery,
		File: bytes.NewReader(testPNG(t, 320, 180, color.White)),
	}, apitest.CurrentCandidate(t, svc, created.ID))
	if err != nil {
		t.Fatalf("AddMedia: %v", err)
	}
	if err := svc.Store().ClearImageCache(context.Background()); err != nil {
		t.Fatalf("clear the image cache: %v", err)
	}

	download, err := svc.ImageSize(context.Background(), work.MediaRequest{
		MediaID: added.ID, Size: "grid", Version: mediaproc.ImageSizeVersion,
		ViewerID: &ownerID, Expires: privateMediaQuery(svc, added.ID, "expires"),
		Signature: privateMediaQuery(svc, added.ID, "signature"),
	})
	if err != nil {
		t.Fatalf("ImageSize cache miss: %v", err)
	}
	if download.InternalRedirect == "" || download.MediaType != "image/jpeg" {
		t.Fatalf("download = %+v", download)
	}

	for _, request := range []struct {
		size    string
		version uint32
	}{
		{size: "1200x630", version: mediaproc.ImageSizeVersion},
		{size: "grid", version: mediaproc.ImageSizeVersion + 1},
	} {
		_, err := svc.ImageSize(context.Background(), work.MediaRequest{
			MediaID: added.ID, Size: request.size, Version: request.version,
		})
		if !errors.Is(err, work.ErrMediaNotFound) {
			t.Fatalf("ImageSize(%q, %d) error = %v, want ErrMediaNotFound",
				request.size, request.version, err)
		}
	}
}

func TestOnlyOwnerAddsImages(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	created := apitest.UploadOne(t, svc, apitest.Owner(t, svc, "media.owner"), "theme.bin", []byte("theme"))
	_, err := svc.AddMedia(context.Background(), work.AddMediaInput{
		OwnerID: uuid.New(), WorkID: created.ID, Role: work.MediaGallery,
		File: bytes.NewReader(testPNG(t, 20, 10, color.White)),
	}, apitest.CurrentCandidate(t, svc, created.ID))
	if !errors.Is(err, work.ErrMediaNotFound) {
		t.Fatalf("AddMedia error = %v, want ErrMediaNotFound", err)
	}
}

func TestUploadKeepsArchiveImages(t *testing.T) {
	t.Parallel()
	archive := archiveWithImage(t, testPNG(t, 90, 45, color.White))
	registry := apitest.RegistryWith(t, apitest.RecognizedModule{Parsed: format.Parsed{
		Type: "character", Format: "recognized",
		Media: []format.Media{{Role: "expression", ImageID: 0}},
	}})
	svc, pool := apitest.WorksWithRegistry(t, registry)
	ownerID := uuid.New()
	if _, err := pool.Exec(context.Background(),
		`insert into users (id, username) values ($1, 'media.extractor')`, ownerID); err != nil {
		t.Fatalf("insert owner: %v", err)
	}
	operation, err := apitest.Uploads(svc).AcceptUpload(context.Background(), upload.UploadInput{
		OwnerID: ownerID, Filename: "card.charx", File: bytes.NewReader(archive),
	})
	if err != nil {
		t.Fatalf("AcceptUpload: %v", err)
	}
	processed, err := apitest.Uploads(svc).ProcessNextUpload(context.Background())
	if err != nil || !processed {
		t.Fatalf("ProcessNextUpload = %v, %v; want true, nil", processed, err)
	}
	operation, err = apitest.Uploads(svc).GetUpload(context.Background(), ownerID, operation.ID)
	if err != nil {
		t.Fatalf("GetUpload: %v", err)
	}
	if operation.Work == nil {
		t.Fatal("upload did not create a work")
	}

	var workID uuid.UUID
	var role string
	var width, height int
	err = pool.QueryRow(context.Background(), `
		select work_id, role, width, height
		  from work_media
		 where work_id = $1
	`, operation.Work.ID).Scan(&workID, &role, &width, &height)
	if err != nil {
		t.Fatalf("read extracted media: %v", err)
	}
	if workID != operation.Work.ID {
		t.Fatalf("extracted media work = %v, want %v", workID, operation.Work.ID)
	}
	if role != "expression" || width != 90 || height != 45 {
		t.Fatalf("extracted media = %s %dx%d", role, width, height)
	}
}

func testPNG(t *testing.T, width, height int, fill color.Color) []byte {
	t.Helper()
	picture := image.NewRGBA(image.Rect(0, 0, width, height))
	for y := range height {
		for x := range width {
			picture.Set(x, y, fill)
		}
	}
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, picture); err != nil {
		t.Fatalf("encode PNG: %v", err)
	}
	return encoded.Bytes()
}

func archiveWithImage(t *testing.T, picture []byte) []byte {
	t.Helper()
	var file bytes.Buffer
	archive := zip.NewWriter(&file)
	for _, entry := range []struct{ name, body string }{
		{name: "card.json", body: `{"spec":"chara_card_v3"}`},
		{name: "assets/icon/main.png", body: string(picture)},
	} {
		writer, err := archive.Create(entry.name)
		if err != nil {
			t.Fatalf("create archive entry: %v", err)
		}
		if _, err := io.WriteString(writer, entry.body); err != nil {
			t.Fatalf("write archive entry: %v", err)
		}
	}
	if err := archive.Close(); err != nil {
		t.Fatalf("close archive: %v", err)
	}
	return file.Bytes()
}
