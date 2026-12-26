package version_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format/modules"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func publicPage(t *testing.T, router *gin.Engine, workID string) string {
	t.Helper()
	page := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/v1/works/"+workID, nil))
	if page.Code != http.StatusOK {
		t.Fatalf("public page: %d %s", page.Code, page.Body.String())
	}
	return page.Body.String()
}

func recordedPage(t *testing.T, router *gin.Engine, workID string, number int) string {
	t.Helper()
	page := apitest.Send(t, router, httptest.NewRequest(http.MethodGet,
		"/v1/works/"+workID+"/versions/"+strconv.Itoa(number)+"/downloads", nil))
	if page.Code != http.StatusOK {
		t.Fatalf("version %d: %d %s", number, page.Code, page.Body.String())
	}
	return page.Body.String()
}

func TestOldVersionsHidePrivatePrompts(t *testing.T) {
	t.Parallel()
	router, session := harness.NewVerifiedRouter(t)
	publicID, privateID := uuid.New(), uuid.New()
	const firstSecret = "Never hand these words to a reader."
	const secondSecret = "Nor these ones either."
	started := apitest.PublishTwoPromptPreset(t, router, session, publicID, privateID,
		"Answer plainly.", firstSecret)

	owner := apitest.FetchStartedWork(t, router, session, started.ID)
	core := apitest.PartSave{Content: owner.Parts["prompt_fragments"].Content}
	core.Content = apitest.PrivatePresetPrompts(publicID, privateID,
		"Answer plainly and briefly.", secondSecret)
	core.AllowedApps = &[]string{"lumiverse"}
	if got := apitest.SavePartWith(t, router, session, started.ID, "prompt_fragments", core); got.Code != http.StatusOK {
		t.Fatalf("edit the prompts: %d %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, router, session, started.ID,
		`{"summary":"Tightened the house rule"}`); got.Code != http.StatusOK {
		t.Fatalf("publish the update: %d %s", got.Code, got.Body.String())
	}

	readers := func() string {
		return publicPage(t, router, started.ID) +
			recordedPage(t, router, started.ID, 1) + recordedPage(t, router, started.ID, 2)
	}
	shown := readers()
	for _, secret := range []string{firstSecret, secondSecret} {
		if strings.Contains(shown, secret) {
			t.Fatalf("a reader was shown %q", secret)
		}
	}
	if !strings.Contains(shown, "Answer plainly and briefly.") {
		t.Fatal("readers lost the ordinary prompt")
	}

	source := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/download/"+started.ID, nil))
	if source.Code != http.StatusNotFound {
		t.Fatalf("public source download = %d, want 404: %s", source.Code, source.Body.String())
	}

	owner = apitest.FetchStartedWork(t, router, session, started.ID)
	core = apitest.PartSave{Content: owner.Parts["prompt_fragments"].Content}
	core.Content = json.RawMessage(strings.ReplaceAll(
		string(core.Content), `"private":true`, `"private":false`))
	core.AllowedApps = &[]string{}
	if got := apitest.SavePartWith(t, router, session, started.ID, "prompt_fragments", core); got.Code != http.StatusConflict {
		t.Fatalf("make public without confirming = %d, want 409: %s", got.Code, got.Body.String())
	}
	confirmed := true
	core.MakePromptsPublic = &confirmed
	if got := apitest.SavePartWith(t, router, session, started.ID, "prompt_fragments", core); got.Code != http.StatusOK {
		t.Fatalf("make the prompt public: %d %s", got.Code, got.Body.String())
	}

	before := readers()
	for _, secret := range []string{firstSecret, secondSecret} {
		if strings.Contains(before, secret) {
			t.Fatalf("%q showed before the owner published making it public", secret)
		}
	}
	if got := apitest.PublishWorkVersion(t, router, session, started.ID, `{"summary":"Shared the house rule"}`); got.Code != http.StatusOK {
		t.Fatalf("publish the public prompt: %d %s", got.Code, got.Body.String())
	}
	if !strings.Contains(publicPage(t, router, started.ID), secondSecret) {
		t.Fatal("the prompt stayed private after the owner published making it public")
	}
}

func TestUnmatchedOldPromptsStayHidden(t *testing.T) {
	t.Parallel()
	router, session := harness.NewVerifiedRouter(t)
	publicID, privateID := uuid.New(), uuid.New()
	const secret = "The reader must never receive these words."
	const houseRule = "Answer plainly."
	started := apitest.PublishTwoPromptPreset(t, router, session, publicID, privateID, houseRule, secret)

	owner := apitest.FetchStartedWork(t, router, session, started.ID)
	core := apitest.PartSave{Content: owner.Parts["prompt_fragments"].Content}
	core.Content = apitest.PrivatePresetPrompts(publicID, privateID, houseRule+" And briefly.", secret)
	core.AllowedApps = &[]string{"lumiverse"}
	if got := apitest.SavePartWith(t, router, session, started.ID, "prompt_fragments", core); got.Code != http.StatusOK {
		t.Fatalf("edit the house rule: %d %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, router, session, started.ID,
		`{"summary":"Tightened the house rule"}`); got.Code != http.StatusOK {
		t.Fatalf("publish the update: %d %s", got.Code, got.Body.String())
	}

	reimportedPublic, reimportedPrivate := uuid.New(), uuid.New()
	owner = apitest.FetchStartedWork(t, router, session, started.ID)
	core = apitest.PartSave{Content: owner.Parts["prompt_fragments"].Content}
	core.Content = apitest.PrivatePresetPrompts(
		reimportedPublic, reimportedPrivate, houseRule+" And briefly.", secret)
	core.AllowedApps = &[]string{"lumiverse"}
	if got := apitest.SavePartWith(t, router, session, started.ID, "prompt_fragments", core); got.Code != http.StatusOK {
		t.Fatalf("reimport the prompts under new ids: %d %s", got.Code, got.Body.String())
	}

	page := publicPage(t, router, started.ID)
	for _, held := range []string{secret, houseRule} {
		if strings.Contains(page, held) {
			t.Fatalf("an unmatched recorded prompt was shown: %q", held)
		}
	}
	source := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/download/"+started.ID, nil))
	if source.Code != http.StatusNotFound {
		t.Fatalf("public source download = %d, want 404", source.Code)
	}

	if got := apitest.PublishWorkVersion(t, router, session, started.ID, `{}`); got.Code != http.StatusOK {
		t.Fatalf("publish the reimported prompts: %d %s", got.Code, got.Body.String())
	}
	page = publicPage(t, router, started.ID)
	if !strings.Contains(page, houseRule) {
		t.Fatal("publishing the new prompts still hid the ordinary one")
	}
	if strings.Contains(page+recordedPage(t, router, started.ID, 2), secret) {
		t.Fatal("publishing the new prompts showed the private one")
	}
}

func TestOldVersionImagesStayPublic(t *testing.T) {
	t.Parallel()
	registry, err := modules.Registry()
	if err != nil {
		t.Fatal(err)
	}
	router, session, _ := harness.NewVerifiedUploadRouter(t, registry)
	started := apitest.StartCharacter(t, router, session)
	apitest.WriteCharacterFloor(t, router, session, started)
	if got := apitest.Send(t, router, apitest.Authorized(
		apitest.MediaUploadRequest(t, started.ID, "avatar", apitest.PNG(t, 40, 60)), session,
	)); got.Code != http.StatusCreated {
		t.Fatalf("upload the first cover: %d", got.Code)
	}
	if got := apitest.PublishWork(t, router, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish: %d %s", got.Code, got.Body.String())
	}
	recorded := apitest.FetchWorkPage(t, router, "/v1/works/"+started.ID).Media[0]
	if got := apitest.Send(t, router, apitest.Authorized(
		apitest.MediaUploadRequest(t, started.ID, "avatar", apitest.PNG(t, 80, 120)), session,
	)); got.Code != http.StatusCreated {
		t.Fatalf("upload the replacement cover: %d", got.Code)
	}
	if got := apitest.PublishWorkVersion(t, router, session, started.ID,
		`{"summary":"Replaced the cover"}`); got.Code != http.StatusOK {
		t.Fatalf("publish the update: %d %s", got.Code, got.Body.String())
	}
	current := apitest.FetchWorkPage(t, router, "/v1/works/"+started.ID).Media[0]
	if current.ID == recorded.ID {
		t.Fatal("the update did not replace the cover")
	}
	served := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, recorded.ThumbURL, nil))
	if served.Code != http.StatusOK || served.Header().Get("Cache-Control") == "private, no-store" {
		t.Fatalf("recorded media = %d %q", served.Code, served.Header().Get("Cache-Control"))
	}
}
