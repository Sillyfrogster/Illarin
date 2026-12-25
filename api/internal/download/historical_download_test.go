package download_test

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type writtenCard struct {
	Data struct {
		Description string `json:"description"`
	} `json:"data"`
}

func describeBlock(t *testing.T, r http.Handler, session *http.Cookie, started apitest.StartedWork, text string) {
	t.Helper()
	coreBlock := apitest.BlockNamed(t, started.Blocks, "character_core")
	core := apitest.EditableBlock(coreBlock)
	core.Elements[0].Content = json.RawMessage(`{"text":"` + text + `"}`)
	if got := apitest.SaveBlock(t, r, session, started.ID, coreBlock.ID, core); got.Code != http.StatusOK {
		t.Fatalf("save the description: %d %s", got.Code, got.Body.String())
	}
}

func downloadVersion(
	t *testing.T,
	r http.Handler,
	session *http.Cookie,
	workID, formatID, query string,
) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/download/"+workID+"/"+formatID+query, nil)
	if session != nil {
		request = apitest.Authorized(request, session)
	}
	return apitest.Send(t, r, request)
}

func archivedCard(t *testing.T, archive []byte) []byte {
	t.Helper()
	opened, err := zip.NewReader(bytes.NewReader(archive), int64(len(archive)))
	if err != nil {
		t.Fatalf("open the CharX: %v", err)
	}
	for _, entry := range opened.File {
		if entry.Name != "card.json" {
			continue
		}
		reader, err := entry.Open()
		if err != nil {
			t.Fatalf("open the card: %v", err)
		}
		defer reader.Close()
		var held bytes.Buffer
		if _, err := held.ReadFrom(reader); err != nil {
			t.Fatalf("read the card: %v", err)
		}
		return held.Bytes()
	}
	t.Fatal("the CharX holds no card")
	return nil
}

func archivedDescription(t *testing.T, archive []byte) string {
	t.Helper()
	var card writtenCard
	if err := json.Unmarshal(archivedCard(t, archive), &card); err != nil {
		t.Fatalf("read the written card: %v", err)
	}
	return card.Data.Description
}

func archivedIcon(t *testing.T, archive []byte) []byte {
	t.Helper()
	for _, image := range archivedCardImages(t, archive) {
		if image.workType == "icon" {
			return image.data
		}
	}
	return nil
}

// publishTwoCoveredVersions publishes a character, then an update with a new description and cover.
func publishTwoCoveredVersions(
	t *testing.T,
	r *gin.Engine,
	session *http.Cookie,
) (apitest.StartedWork, []byte, []byte) {
	t.Helper()
	started := apitest.StartCharacter(t, r, session)
	apitest.WriteCharacterFloor(t, r, session, started)
	firstCover := apitest.PNG(t, 32, 32)
	apitest.UploadedImageID(t, r, session, started.ID, "avatar", firstCover)
	if got := apitest.PublishWork(t, r, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish: %d %s", got.Code, got.Body.String())
	}
	secondCover := apitest.PNG(t, 40, 40)
	apitest.UploadedImageID(t, r, session, started.ID, "avatar", secondCover)
	describeBlock(t, r, session, started, "She has moved to the east shelf.")
	if got := apitest.PublishWorkVersion(t, r, session, started.ID,
		`{"summary":"Moved her to the east shelf"}`); got.Code != http.StatusOK {
		t.Fatalf("publish the update: %d %s", got.Code, got.Body.String())
	}
	return started, firstCover, secondCover
}

func TestAnOlderVersionDownloadsWhatItRecordedAndTheNewestWhatReadersHave(t *testing.T) {
	t.Parallel()
	r, session, _, _ := harness.NewCharacterUploadRouterWithPool(t)
	started, firstCover, secondCover := publishTwoCoveredVersions(t, r, session)

	older := downloadVersion(t, r, nil, started.ID, "charx", "?version=1")
	if older.Code != http.StatusOK {
		t.Fatalf("download version 1: %d %s", older.Code, older.Body.String())
	}
	if got := archivedDescription(t, older.Body.Bytes()); got != "She keeps the books that forget themselves." {
		t.Errorf("version 1 description = %q, want the one it recorded", got)
	}
	if !bytes.Equal(archivedIcon(t, older.Body.Bytes()), firstCover) {
		t.Error("version 1 does not carry the cover it recorded")
	}
	if got := older.Header().Get("Content-Disposition"); !strings.Contains(got, "version-1") {
		t.Errorf("disposition = %q, want the update named in the filename", got)
	}

	newest := downloadVersion(t, r, nil, started.ID, "charx", "")
	if newest.Code != http.StatusOK {
		t.Fatalf("download the newest: %d %s", newest.Code, newest.Body.String())
	}
	if got := archivedDescription(t, newest.Body.Bytes()); got != "She has moved to the east shelf." {
		t.Errorf("newest description = %q, want the published one", got)
	}
	if !bytes.Equal(archivedIcon(t, newest.Body.Bytes()), secondCover) {
		t.Error("the newest version does not carry the current cover")
	}
	if got := newest.Header().Get("Content-Disposition"); strings.Contains(got, "version-") {
		t.Errorf("disposition = %q, want no update named on the current file", got)
	}
}

func TestAnOlderVersionsPicturesOutliveTheirReplacement(t *testing.T) {
	t.Parallel()
	r, session, works, pool := harness.NewCharacterUploadRouterWithPool(t)
	started, firstCover, _ := publishTwoCoveredVersions(t, r, session)

	for range 2 {
		if _, err := cleanup(works).Cleanup(t.Context()); err != nil {
			t.Fatalf("cleanup: %v", err)
		}
		if _, err := pool.Exec(t.Context(),
			`update blob_cleanup_marks set marked_at = marked_at - interval '2 days'`); err != nil {
			t.Fatalf("age the cleanup marks: %v", err)
		}
	}

	older := downloadVersion(t, r, nil, started.ID, "charx", "?version=1")
	if older.Code != http.StatusOK {
		t.Fatalf("download version 1 after the cleanup: %d %s", older.Code, older.Body.String())
	}
	if !bytes.Equal(archivedIcon(t, older.Body.Bytes()), firstCover) {
		t.Error("the cleanup took the cover version 1 recorded")
	}
}

func TestAHistoricalDownloadNeverCarriesUnpublishedWork(t *testing.T) {
	t.Parallel()
	r, session, _, _ := harness.NewCharacterUploadRouterWithPool(t)
	started, firstCover, secondCover := publishTwoCoveredVersions(t, r, session)
	describeBlock(t, r, session, started, "She is thinking about the north shelf.")
	apitest.UploadedImageID(t, r, session, started.ID, "avatar", apitest.PNG(t, 48, 48))

	for _, reader := range []struct {
		name    string
		session *http.Cookie
	}{{"a stranger", nil}, {"the owner", session}} {
		for _, version := range []struct {
			query       string
			description string
			cover       []byte
		}{
			{"?version=1", "She keeps the books that forget themselves.", firstCover},
			{"?version=2", "She has moved to the east shelf.", secondCover},
			{"", "She has moved to the east shelf.", secondCover},
		} {
			download := downloadVersion(t, r, reader.session, started.ID, "charx", version.query)
			if download.Code != http.StatusOK {
				t.Fatalf("%s downloads %q: %d %s", reader.name, version.query, download.Code, download.Body.String())
			}
			if got := archivedDescription(t, download.Body.Bytes()); got != version.description {
				t.Errorf("%s downloads %q with description %q, want %q", reader.name, version.query, got, version.description)
			}
			if !bytes.Equal(archivedIcon(t, download.Body.Bytes()), version.cover) {
				t.Errorf("%s downloads %q with a cover that is not the recorded one", reader.name, version.query)
			}
		}
	}
}

func TestAnOlderVersionKeepsThePreservedDataItRecorded(t *testing.T) {
	t.Parallel()
	r, session, works := harness.NewCharacterUploadRouter(t)
	workID := apitest.UploadedCharacterID(t, r, session, works, apitest.CardWithThirdPartyNamespaces)
	apitest.PublishCharacter(t, r, session, workID)
	removed := apitest.Send(t, r, apitest.Authorized(httptest.NewRequest(
		http.MethodDelete, "/v1/works/"+workID+"/preserved/chub", nil), session))
	if removed.Code != http.StatusNoContent {
		t.Fatalf("delete chub: %d %s", removed.Code, removed.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, r, session, workID,
		`{"summary":"Dropped the chub data"}`); got.Code != http.StatusOK {
		t.Fatalf("publish the update: %d %s", got.Code, got.Body.String())
	}

	older := downloadVersion(t, r, nil, workID, "chara_card_v3", "?version=1")
	if older.Code != http.StatusOK {
		t.Fatalf("download version 1: %d %s", older.Code, older.Body.String())
	}
	if _, kept := apitest.NamespacesOf(t, apitest.CardBodyOf(t, older.Body.Bytes())["extensions"])["chub"]; !kept {
		t.Error("version 1 lost the chub namespace it recorded")
	}
	newest := downloadVersion(t, r, nil, workID, "chara_card_v3", "")
	if newest.Code != http.StatusOK {
		t.Fatalf("download the newest: %d %s", newest.Code, newest.Body.String())
	}
	if _, kept := apitest.NamespacesOf(t, apitest.CardBodyOf(t, newest.Body.Bytes())["extensions"])["chub"]; kept {
		t.Error("the newest version still carries the chub namespace the creator removed")
	}
}

func TestAHistoricalDownloadHoldsTheCurrentPrivatePrompts(t *testing.T) {
	t.Parallel()
	router, session := harness.NewVerifiedRouter(t)
	publicID, privateID := uuid.New(), uuid.New()
	const firstSecret = "The first private instruction."
	const secondSecret = "The second private instruction."
	started := apitest.PublishTwoPromptPreset(t, router, session, publicID, privateID, "Answer plainly.", firstSecret)
	owner := apitest.FetchStartedWork(t, router, session, started.ID)
	core := apitest.EditableBlock(apitest.BlockNamed(t, owner.Blocks, "preset_core"))
	core.Elements[0].Content = apitest.PrivatePresetPrompts(publicID, privateID, "Answer plainly.", secondSecret)
	core.AllowedApps = &[]string{"lumiverse"}
	if got := apitest.SaveBlock(t, router, session, started.ID, owner.Blocks[0].ID, core); got.Code != http.StatusOK {
		t.Fatalf("edit the private prompt: %d %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, router, session, started.ID,
		`{"summary":"Reworded the private instruction"}`); got.Code != http.StatusOK {
		t.Fatalf("publish the update: %d %s", got.Code, got.Body.String())
	}

	for _, reader := range []struct {
		name    string
		session *http.Cookie
	}{{"a stranger", nil}, {"the owner", session}} {
		for _, query := range []string{"?version=1", "?version=2"} {
			refused := downloadVersion(t, router, reader.session, started.ID, "preset_lumiverse", query)
			if refused.Code != http.StatusNotFound {
				t.Fatalf("%s wrote a private prompt preset %q: %d", reader.name, query, refused.Code)
			}
		}
	}

	owner = apitest.FetchStartedWork(t, router, session, started.ID)
	core = apitest.EditableBlock(apitest.BlockNamed(t, owner.Blocks, "preset_core"))
	core.Elements[0].Content = apitest.PrivatePresetPrompts(publicID, privateID, "Answer plainly.", secondSecret)
	core.Elements[0].Content = json.RawMessage(strings.ReplaceAll(
		string(core.Elements[0].Content), `"private":true`, `"private":false`))
	core.AllowedApps = &[]string{}
	confirmed := true
	core.MakePromptsPublic = &confirmed
	if got := apitest.SaveBlock(t, router, session, started.ID, owner.Blocks[0].ID, core); got.Code != http.StatusOK {
		t.Fatalf("make the prompt public: %d %s", got.Code, got.Body.String())
	}

	early := downloadVersion(t, router, nil, started.ID, "preset_lumiverse", "?version=2")
	if early.Code != http.StatusNotFound {
		t.Fatalf("download before the public prompt is published = %d, want 404", early.Code)
	}
	if got := apitest.PublishWorkVersion(t, router, session, started.ID, `{}`); got.Code != http.StatusOK {
		t.Fatalf("publish the public prompt: %d %s", got.Code, got.Body.String())
	}
	first := downloadVersion(t, router, nil, started.ID, "preset_lumiverse", "?version=1")
	if first.Code != http.StatusOK {
		t.Fatalf("download version 1 once public: %d %s", first.Code, first.Body.String())
	}
	if !strings.Contains(first.Body.String(), firstSecret) || strings.Contains(first.Body.String(), secondSecret) {
		t.Error("version 1 does not carry the instruction it recorded, and only that one")
	}
	second := downloadVersion(t, router, nil, started.ID, "preset_lumiverse", "?version=2")
	if second.Code != http.StatusOK {
		t.Fatalf("download version 2 once public: %d %s", second.Code, second.Body.String())
	}
	if !strings.Contains(second.Body.String(), secondSecret) {
		t.Error("version 2 does not carry the instruction it recorded")
	}
}

func TestAVersionThatRecordedAPrivatePromptStaysUnwritableAfterItsRemoval(t *testing.T) {
	t.Parallel()
	router, session := harness.NewVerifiedRouter(t)
	publicID, privateID := uuid.New(), uuid.New()
	const secret = "Words that were private when version 1 was recorded."
	started := apitest.PublishTwoPromptPreset(t, router, session, publicID, privateID, "Answer plainly.", secret)
	owner := apitest.FetchStartedWork(t, router, session, started.ID)
	core := apitest.EditableBlock(apitest.BlockNamed(t, owner.Blocks, "preset_core"))
	core.Elements[0].Content = json.RawMessage(`{"groups":[],"fragments":[` +
		`{"id":"` + publicID.String() + `","name":"House rule","role":"system","text":"Answer plainly.","enabled":true}]}`)
	core.AllowedApps = &[]string{}
	if got := apitest.SaveBlock(t, router, session, started.ID, owner.Blocks[0].ID, core); got.Code != http.StatusOK {
		t.Fatalf("remove the private prompt: %d %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, router, session, started.ID,
		`{"summary":"Removed the private instruction"}`); got.Code != http.StatusOK {
		t.Fatalf("publish the update: %d %s", got.Code, got.Body.String())
	}

	newest := downloadVersion(t, router, nil, started.ID, "preset_lumiverse", "")
	if newest.Code != http.StatusOK {
		t.Fatalf("download the newest: %d %s", newest.Code, newest.Body.String())
	}
	older := downloadVersion(t, router, nil, started.ID, "preset_lumiverse", "?version=1")
	if older.Code != http.StatusNotFound {
		t.Fatalf("version 1 was written with a prompt that was private when it was recorded: %d", older.Code)
	}
	if strings.Contains(older.Body.String(), secret) {
		t.Fatal("the refusal carried the private text")
	}
}

func TestHistoryFollowsTheWorkThroughDeletionRecoveryAndPurge(t *testing.T) {
	t.Parallel()
	r, session, works, pool := harness.NewCharacterUploadRouterWithPool(t)
	started, firstCover, _ := publishTwoCoveredVersions(t, r, session)

	deleted := apitest.Send(t, r, apitest.Authorized(httptest.NewRequest(http.MethodDelete, "/v1/works/"+started.ID, nil), session))
	if deleted.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", deleted.Code, deleted.Body.String())
	}
	for _, reader := range []*http.Cookie{nil, session} {
		if got := downloadVersion(t, r, reader, started.ID, "charx", "?version=1"); got.Code != http.StatusNotFound {
			t.Fatalf("a deleted work still wrote version 1: %d", got.Code)
		}
	}
	restored := apitest.Send(t, r, apitest.Authorized(httptest.NewRequest(http.MethodPost, "/v1/works/"+started.ID+"/restore", nil), session))
	if restored.Code != http.StatusNoContent {
		t.Fatalf("restore: %d %s", restored.Code, restored.Body.String())
	}
	recovered := downloadVersion(t, r, nil, started.ID, "charx", "?version=1")
	if recovered.Code != http.StatusOK || !bytes.Equal(archivedIcon(t, recovered.Body.Bytes()), firstCover) {
		t.Fatalf("version 1 after recovery = %d, want it whole again", recovered.Code)
	}

	digest := sha256.Sum256(firstCover)
	var coverID uuid.UUID
	if err := pool.QueryRow(t.Context(), `select id from blobs where sha256 = $1`, digest[:]).Scan(&coverID); err != nil {
		t.Fatalf("find the first cover: %v", err)
	}
	apitest.EraseFile(t, works, coverID)
	purged := downloadVersion(t, r, nil, started.ID, "charx", "?version=1")
	if purged.Code != http.StatusOK {
		t.Fatalf("version 1 after the purge: %d %s", purged.Code, purged.Body.String())
	}
	if archivedIcon(t, purged.Body.Bytes()) != nil {
		t.Fatal("version 1 still carries the purged cover")
	}

	deleted = apitest.Send(t, r, apitest.Authorized(httptest.NewRequest(http.MethodDelete, "/v1/works/"+started.ID, nil), session))
	if deleted.Code != http.StatusNoContent {
		t.Fatalf("delete again: %d %s", deleted.Code, deleted.Body.String())
	}
	if _, err := pool.Exec(t.Context(),
		`update works set recoverable_until = now() - interval '1 second' where id = $1`, started.ID); err != nil {
		t.Fatalf("expire the recovery window: %v", err)
	}
	for range 2 {
		if _, err := cleanup(works).Cleanup(t.Context()); err != nil {
			t.Fatalf("cleanup: %v", err)
		}
		if _, err := pool.Exec(t.Context(),
			`update blob_cleanup_marks set marked_at = marked_at - interval '2 days'`); err != nil {
			t.Fatalf("age the cleanup marks: %v", err)
		}
	}
	if got := downloadVersion(t, r, session, started.ID, "charx", "?version=2"); got.Code != http.StatusNotFound {
		t.Fatalf("a finally deleted work still wrote version 2: %d", got.Code)
	}
	var kept int
	if err := pool.QueryRow(t.Context(), `select count(*) from work_versions where work_id = $1`, started.ID).Scan(&kept); err != nil || kept != 0 {
		t.Fatalf("recorded versions after final deletion = %d, error = %v; want none", kept, err)
	}
	var blobs int
	if err := pool.QueryRow(t.Context(), `select count(*) from blobs blob
		where exists (select 1 from work_media media where media.blob_id = blob.id and media.work_id = $1)`, started.ID).Scan(&blobs); err != nil || blobs != 0 {
		t.Fatalf("picture blobs after final deletion = %d, error = %v; want none", blobs, err)
	}
}

type recordedDownloadsBody struct {
	Version           apitest.RecordedVersionBody `json:"version"`
	Type              string                      `json:"type"`
	HasPrivatePrompts bool                        `json:"hasPrivatePrompts"`
	Downloads         []apitest.DownloadFormat    `json:"downloads"`
	AppFormats        []apitest.AppFormat         `json:"appFormats"`
	Blocks            []apitest.StartedBlock      `json:"blocks"`
	Media             []struct {
		ID       string `json:"id"`
		IsCover  bool   `json:"isCover"`
		ThumbURL string `json:"thumbUrl"`
		Bytes    int    `json:"bytes"`
	} `json:"media"`
}

func readVersionDownloads(
	t *testing.T,
	r http.Handler,
	session *http.Cookie,
	workID string,
	number int,
) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet,
		"/v1/works/"+workID+"/versions/"+strconv.Itoa(number)+"/downloads", nil)
	if session != nil {
		request = apitest.Authorized(request, session)
	}
	return apitest.Send(t, r, request)
}

func TestAVersionWithPrivatePromptsOffersNoFileAndSaysWhy(t *testing.T) {
	t.Parallel()
	setupRouter, router, session, _ := harness.NewVerifiedRoutersWithService(t, 1<<20, api.DefaultDeadlines())
	publicID, privateID := uuid.New(), uuid.New()
	const secret = "Not for a file."
	started := apitest.PublishTwoPromptPreset(t, router, session, publicID, privateID, "Answer plainly.", secret)

	for _, reader := range []*http.Cookie{nil, session} {
		answer := readVersionDownloads(t, router, reader, started.ID, 1)
		if answer.Code != http.StatusOK {
			t.Fatalf("version with private prompts downloads: %d %s", answer.Code, answer.Body.String())
		}
		offered := apitest.DecodeResponse[recordedDownloadsBody](t, answer)
		if !offered.HasPrivatePrompts || len(offered.Downloads) != 0 || len(offered.AppFormats) != 0 {
			t.Fatalf("a version with private prompts offered a file: %+v", offered)
		}
		if strings.Contains(answer.Body.String(), secret) {
			t.Fatal("the private text reached the download choices")
		}
	}

	other := apitest.SignUp(t, setupRouter, "onlooker@example.com", "onlooker.reader")
	takenDown := apitest.Send(t, router, apitest.Authorized(httptest.NewRequest(http.MethodDelete, "/v1/works/"+started.ID, nil), session))
	if takenDown.Code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", takenDown.Code, takenDown.Body.String())
	}
	if got := readVersionDownloads(t, router, other, started.ID, 1); got.Code != http.StatusNotFound {
		t.Fatalf("a deleted work answered a stranger: %d", got.Code)
	}
}

// cleanup cleans up blobs the way the server's background cleanup does
func cleanup(works *work.Service) *storage.Cleanup {
	return storage.NewCleanup(works.Pool(), works.Store())
}
