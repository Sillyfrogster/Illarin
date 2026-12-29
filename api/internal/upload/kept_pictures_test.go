package upload_test

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"image/png"
	"io"
	"strings"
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
	export, err := download.NewService(works.Pool(), works).OpenExport(t.Context(), id, nil, "charx", nil, nil)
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

	done, err := uploads.ShowKeptPictures(t.Context())
	if err != nil {
		t.Fatalf("ShowKeptPictures: %v", err)
	}
	if want := (upload.ShownPictures{Works: 1, Pictures: 2, Unopened: 1}); done != want {
		t.Fatalf("moved %+v, want %+v", done, want)
	}
	if shown := pictureNames(t, works, id, shownVersion(id)); len(shown[part.RoleExpressions]) != 0 || len(shown[part.RoleGallery]) != 1 {
		t.Errorf("readers already see %v", shown)
	}
	drafted := pictureNames(t, works, id, workingVersion(id))
	if faces := drafted[part.RoleExpressions]; len(faces) != 1 || faces[0] != "happy" || len(drafted[part.RoleGallery]) != 2 {
		t.Errorf("the draft holds %v, want one expression and two gallery pictures", drafted)
	}
	if done, err = uploads.ShowKeptPictures(t.Context()); err != nil || done.Works != 0 {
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

const (
	dressedGardener = `{"spec":"chara_card_v3","spec_version":"3.0","data":{"name":"Fern","description":"Tends the beds.",
		"first_mes":"Mind the roses.","alternate_greetings":["Frost tonight.","The beds are bare."]}}`
	gardenerLooks = `{"version":1,
		"alternate_fields":{"scenario":[{"id":"frost","label":"Frost","content":"The first hard frost."}]},
		"alternate_avatars":[{"id":"winter","label":"Winter","path":"assets/icon/image/winter.png"}],
		"avatar_bindings":{"primary":{"greeting_index":2},"winter":{"scenario":"frost","greeting_index":1}}}`
	winterCover = "assets/icon/image/winter.png"
)

func looksOf(t *testing.T, works *work.Service, id uuid.UUID, read func(*testing.T, pgx.Tx) work.FullVersion) (looks []part.ImageItem, greetings []part.TextItem) {
	t.Helper()
	if err := pgx.BeginFunc(t.Context(), works.Pool(), func(tx pgx.Tx) error {
		for _, one := range read(t, tx).Parts {
			switch content := one.Content.(type) {
			case part.ImageSet:
				if one.Role == part.RoleLooks {
					looks = content.Images
				}
			case part.TextSet:
				greetings = content.Texts
			}
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	return looks, greetings
}

func greetingNumbers(t *testing.T, files map[string]string) map[string]any {
	t.Helper()
	var held struct {
		Bindings map[string]map[string]any `json:"avatar_bindings"`
	}
	if err := json.Unmarshal([]byte(files[lumiverseFile]), &held); err != nil {
		t.Fatal(err)
	}
	numbers := make(map[string]any)
	for id, binding := range held.Bindings {
		numbers[id] = binding["greeting_index"]
	}
	return numbers
}

func TestLooksFromOlderUploadsWait(t *testing.T) {
	t.Parallel()
	winter := apitest.PNG(t, 20, 30)
	works, id := publishedFile(t, "fern.charx", string(apitest.ExtensionZip(t, map[string]string{
		"card.json": dressedGardener, lumiverseFile: gardenerLooks, winterCover: string(winter),
	})))
	looks, greetings := looksOf(t, works, id, shownVersion(id))
	if len(looks) != 1 || looks[0].Look.Scenario != "The first hard frost." || *looks[0].Look.Greeting != greetings[1].ID {
		t.Fatalf("the upload read looks %+v beside greetings %+v", looks, greetings)
	}
	payload, err := json.Marshal(map[string][]byte{"bytes": winter})
	if err != nil {
		t.Fatal(err)
	}
	setStored(t, works, `delete from work_parts where role = 'looks'`)
	setStored(t, works, `delete from work_kept_data where namespace = 'lumiverse_main_greeting'`)
	setStored(t, works, `insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
		select id, 'asset', work_id, 'archive:`+winterCover+`', '`+string(payload)+`' from work_versions`)
	setStored(t, works, `update work_parts set content = jsonb_set(content, '{texts}',
		jsonb_build_array(content->'texts'->2, content->'texts'->1, content->'texts'->0)) where role = 'greetings'`)

	repaired(t, works, apitest.NoPictures)
	uploads := upload.NewService(works.Pool(), works, apitest.NoPictures)
	if done, err := uploads.ShowKeptPictures(t.Context()); err != nil || done != (upload.ShownPictures{Works: 1, Pictures: 1}) {
		t.Fatalf("moved %+v, %v", done, err)
	}
	if shown, _ := looksOf(t, works, id, shownVersion(id)); len(shown) != 0 {
		t.Errorf("readers already see %+v", shown)
	}
	if done, err := uploads.ShowKeptPictures(t.Context()); err != nil || done.Works != 0 {
		t.Errorf("a second run changed %+v, %v", done, err)
	}
	if _, err := works.Pool().Exec(t.Context(), `select publish_draft($1, '', '', null)`, id); err != nil {
		t.Fatal(err)
	}
	looks, greetings = looksOf(t, works, id, shownVersion(id))
	if len(looks) != 1 || *looks[0].Look.Greeting != greetings[1].ID {
		t.Fatalf("published looks %+v beside greetings %+v", looks, greetings)
	}
	files := charxFiles(t, works, id)
	if numbers := greetingNumbers(t, files); numbers["primary"] != 0.0 || numbers["winter"] != 1.0 {
		t.Errorf("the download's looks open with greetings %v", numbers)
	}
	if files[winterCover] != string(winter) || len(files) != 3 {
		t.Errorf("the download holds %d files, want the look's cover once", len(files))
	}
}

func cardIn(t *testing.T, picture []byte) []byte {
	t.Helper()
	_, held, found := bytes.Cut(picture, []byte("tEXtchara\x00"))
	if !found {
		t.Fatal("the picture holds no card")
	}
	size := binary.BigEndian.Uint32(picture[len(picture)-len(held)-14:])
	card, err := base64.StdEncoding.DecodeString(string(held[:size-6]))
	if err != nil {
		t.Fatal(err)
	}
	return card
}

func TestPickedLookFillsCard(t *testing.T) {
	t.Parallel()
	main, winter := apitest.PNG(t, 10, 10), apitest.PNG(t, 20, 30)
	works, id := publishedFile(t, "fern.charx", string(apitest.ExtensionZip(t, map[string]string{
		"card.json": dressedGardener, lumiverseFile: gardenerLooks,
		"assets/icon/image/main.png": string(main), winterCover: string(winter),
	})))
	looks, _ := looksOf(t, works, id, shownVersion(id))
	files := download.NewService(works.Pool(), works)
	exported, err := files.OpenExport(t.Context(), id, nil, "chara_card_v2", nil, &looks[0].ID)
	if err != nil {
		t.Fatal(err)
	}
	card := apitest.CardBodyOf(t, cardIn(t, exported.Body))
	for field, want := range map[string]string{
		"first_mes": `"Frost tonight."`, "scenario": `"The first hard frost."`, "description": `"Tends the beds."`,
		"alternate_greetings": `["Mind the roses.","The beds are bare."]`,
	} {
		if string(card[field]) != want {
			t.Errorf("%s = %s, want %s", field, card[field], want)
		}
	}
	if !strings.Contains(exported.Filename, "winter") {
		t.Errorf("the file is called %q, want the look in its name", exported.Filename)
	}
	cover, err := png.DecodeConfig(bytes.NewReader(exported.Body))
	if err != nil || cover.Width != 20 {
		t.Errorf("the card's picture is %d wide, %v, want the look's cover", cover.Width, err)
	}
	unknown := uuid.New()
	if _, err := files.OpenExport(t.Context(), id, nil, "chara_card_v2", nil, &unknown); err == nil {
		t.Error("a look the work doesn't have was downloaded")
	}
}

func TestKeptLooksStayInDraft(t *testing.T) {
	t.Parallel()
	works, id := publishedFile(t, "fern.charx", string(apitest.ExtensionZip(t, map[string]string{
		"card.json": dressedGardener, lumiverseFile: gardenerLooks, winterCover: string(apitest.PNG(t, 20, 30)),
	})))
	var owner uuid.UUID
	candidate := &work.Candidate{}
	if err := works.Pool().QueryRow(t.Context(), `select owner_id, drafted_changes_version from works where id = $1`, id).
		Scan(&owner, &candidate.Version); err != nil {
		t.Fatal(err)
	}
	uploads := apitest.Uploads(works)
	staged, err := uploads.AcceptOriginalFile(t.Context(), upload.OriginalFileInput{
		OwnerID: owner, WorkID: id, Filename: "fern.json", File: strings.NewReader(dressedGardener),
	}, candidate)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := uploads.ProcessNextUpload(t.Context()); err != nil {
		t.Fatal(err)
	}
	if _, err := uploads.AcceptReplacement(t.Context(), owner, id, staged.ID, candidate,
		map[string]string{string(part.RoleLooks): "keep"}, false); err != nil {
		t.Fatal(err)
	}
	looks, _ := looksOf(t, works, id, workingVersion(id))
	var drafted bool
	if err := works.Pool().QueryRow(t.Context(), `select exists (
		select from work_version_media where version_id = working_of($1) and media_id = $2)`, id, looks[0].MediaID).Scan(&drafted); err != nil || !drafted {
		t.Errorf("the draft lost the kept look's cover: %v", err)
	}
}
