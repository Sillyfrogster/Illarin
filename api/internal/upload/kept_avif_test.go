package upload_test

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"io"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/download"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	gardener       = `{"spec":"chara_card_v3","spec_version":"3.0","data":{"name":"Fern","description":"Tends the beds.","first_mes":"Mind the roses."}}`
	gardenerFaces  = `{"version":1,"expressions":{"enabled":true,"mappings":{"happy":"assets/other/image/expr_happy.avif"}}}`
	happyFace      = "assets/other/image/expr_happy.avif"
	gardenPicture  = "assets/other/image/garden.avif"
	brokenPicture  = "assets/other/image/broken.avif"
	lumiverseFile  = "lumiverse_modules.json"
	brokenAVIFData = "\x00\x00\x00\x18ftypavif but nothing after it"
)

func charxFiles(t *testing.T, works *work.Service, id uuid.UUID) map[string]string {
	t.Helper()
	export, err := download.NewService(works.Pool(), works).OpenExport(t.Context(), id, nil, "charx", nil)
	if err != nil {
		t.Fatalf("download: %v", err)
	}
	var file bytes.Buffer
	if err := export.Stream(&file); err != nil {
		t.Fatalf("write the download: %v", err)
	}
	archive, err := zip.NewReader(bytes.NewReader(file.Bytes()), int64(file.Len()))
	if err != nil {
		t.Fatal(err)
	}
	files := make(map[string]string)
	for _, entry := range archive.File {
		opened, err := entry.Open()
		if err != nil {
			t.Fatal(err)
		}
		held, err := io.ReadAll(opened)
		if err != nil {
			t.Fatal(err)
		}
		files[entry.Name] = string(held)
	}
	return files
}

func pictureNames(t *testing.T, works *work.Service, id uuid.UUID, read func(*testing.T, pgx.Tx) work.FullVersion) map[part.Role][]string {
	t.Helper()
	names := make(map[part.Role][]string)
	err := pgx.BeginFunc(t.Context(), works.Pool(), func(tx pgx.Tx) error {
		for _, one := range read(t, tx).Parts {
			if set, ok := one.Content.(part.ImageSet); ok {
				for _, image := range set.Images {
					names[one.Role] = append(names[one.Role], image.Name)
				}
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return names
}

func holdsPicture(files map[string]string, picture []byte) bool {
	for _, held := range files {
		if held == string(picture) {
			return true
		}
	}
	return false
}

func TestAVIFSurvivesCharX(t *testing.T) {
	t.Parallel()
	happy, garden := apitest.AVIF(t, 40), apitest.AVIF(t, 200)
	works, id := publishedFile(t, "fern.charx", string(apitest.ExtensionZip(t, map[string]string{
		"card.json": gardener, lumiverseFile: gardenerFaces,
		happyFace: string(happy), gardenPicture: string(garden), brokenPicture: brokenAVIFData,
	})))

	shown := pictureNames(t, works, id, shownVersion(id))
	if faces := shown[part.RoleExpressions]; len(faces) != 1 || faces[0] != "happy" || len(shown[part.RoleGallery]) != 1 {
		t.Fatalf("the page shows %v, want one expression and one gallery picture", shown)
	}
	if done := repaired(t, works, apitest.NoPictures); done.Restored != 0 {
		t.Errorf("a repair changed a whole card: %+v", done)
	}
	files := charxFiles(t, works, id)
	if !holdsPicture(files, happy) || !holdsPicture(files, garden) {
		t.Error("the download lost an AVIF picture")
	}
	if files[brokenPicture] != brokenAVIFData {
		t.Errorf("the unopened picture came back as %q", files[brokenPicture])
	}
}

func shownVersion(id uuid.UUID) func(*testing.T, pgx.Tx) work.FullVersion {
	return func(t *testing.T, tx pgx.Tx) work.FullVersion {
		found, err := work.ReadShown(t.Context(), tx, id)
		if err != nil {
			t.Fatal(err)
		}
		return found
	}
}

func workingVersion(id uuid.UUID) func(*testing.T, pgx.Tx) work.FullVersion {
	return func(t *testing.T, tx pgx.Tx) work.FullVersion {
		found, err := work.ReadWorking(t.Context(), tx, id)
		if err != nil {
			t.Fatal(err)
		}
		return found
	}
}

func TestKeptAVIFWaitsForPublish(t *testing.T) {
	t.Parallel()
	happy, garden := apitest.AVIF(t, 40), apitest.AVIF(t, 200)
	works, id := publishedFile(t, "fern.charx", string(apitest.ExtensionZip(t, map[string]string{
		"card.json": gardener, lumiverseFile: gardenerFaces,
		"assets/other/image/shed.png": string(apitest.PNG(t, 20, 30)),
	})))
	for name, data := range map[string][]byte{happyFace: happy, gardenPicture: garden, brokenPicture: []byte(brokenAVIFData)} {
		payload, err := json.Marshal(map[string]string{"bytes": base64.StdEncoding.EncodeToString(data)})
		if err != nil {
			t.Fatal(err)
		}
		setStored(t, works, `insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
			select id, 'asset', work_id, 'archive:`+name+`', '`+string(payload)+`' from work_versions`)
	}
	uploads := upload.NewService(works.Pool(), works, apitest.NoPictures)

	done, err := uploads.ShowKeptAVIF(t.Context())
	if err != nil {
		t.Fatalf("ShowKeptAVIF: %v", err)
	}
	if want := (upload.ShownAVIF{Works: 1, Pictures: 2, Unopened: 1}); done != want {
		t.Fatalf("moved %+v, want %+v", done, want)
	}
	if shown := pictureNames(t, works, id, shownVersion(id)); len(shown[part.RoleExpressions]) != 0 || len(shown[part.RoleGallery]) != 1 {
		t.Errorf("readers already see %v", shown)
	}
	drafted := pictureNames(t, works, id, workingVersion(id))
	if faces := drafted[part.RoleExpressions]; len(faces) != 1 || faces[0] != "happy" || len(drafted[part.RoleGallery]) != 2 {
		t.Errorf("the draft holds %v, want one expression and two gallery pictures", drafted)
	}
	if done, err = uploads.ShowKeptAVIF(t.Context()); err != nil || done.Works != 0 {
		t.Errorf("a second run changed %+v, %v", done, err)
	}

	if _, err := works.Pool().Exec(t.Context(), `select publish_draft($1, '', '', null)`, id); err != nil {
		t.Fatal(err)
	}
	files := charxFiles(t, works, id)
	if !holdsPicture(files, happy) || !holdsPicture(files, garden) || files[brokenPicture] != brokenAVIFData {
		t.Error("the download lost an AVIF picture")
	}
	if len(files) != 6 {
		t.Errorf("the download holds %d files, want each picture once", len(files))
	}
}
