package version_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func hasDraft(t *testing.T, pool *pgxpool.Pool, workID string) bool {
	t.Helper()
	var drafted bool
	if err := pool.QueryRow(t.Context(), `select draft_of($1) is not null`, workID).Scan(&drafted); err != nil {
		t.Fatal(err)
	}
	return drafted
}

func discardRequest(session *http.Cookie, workID string) *http.Request {
	return apitest.Authorized(httptest.NewRequest(http.MethodDelete,
		"/v1/works/"+workID+"/versions/drafted-changes", nil), session)
}

func TestDraftLastsFromEditToPublish(t *testing.T) {
	t.Parallel()
	_, r, session, _, pool := harness.NewVerifiedRoutersWithPool(t, 1<<20, api.DefaultDeadlines())
	started := apitest.StartCharacter(t, r, session)
	apitest.WriteCharacterFloor(t, r, session, started)
	if got := apitest.PublishWork(t, r, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish = %d: %s", got.Code, got.Body.String())
	}
	apitest.FetchStartedWork(t, r, session, started.ID)
	if hasDraft(t, pool, started.ID) {
		t.Fatal("a draft was made before anything was edited")
	}
	if got := apitest.PublishWorkVersion(t, r, session, started.ID, `{}`); got.Code != http.StatusConflict {
		t.Fatalf("publish without an edit = %d: %s", got.Code, got.Body.String())
	}
	if got := apitest.SavePart(t, r, session, started.ID, "description", `{"text":"Edited."}`); got.Code != http.StatusOK {
		t.Fatalf("edit = %d: %s", got.Code, got.Body.String())
	}
	if !hasDraft(t, pool, started.ID) {
		t.Fatal("an edit made no draft")
	}
	if got := apitest.PublishWorkVersion(t, r, session, started.ID, `{}`); got.Code != http.StatusOK {
		t.Fatalf("publish the edit = %d: %s", got.Code, got.Body.String())
	}
	if hasDraft(t, pool, started.ID) {
		t.Fatal("publishing left a draft behind")
	}
}

func TestDiscardDeletesDraft(t *testing.T) {
	t.Parallel()
	_, r, session, _, pool := harness.NewVerifiedRoutersWithPool(t, 1<<20, api.DefaultDeadlines())
	started := apitest.StartCharacter(t, r, session)
	apitest.WriteCharacterFloor(t, r, session, started)
	if got := apitest.Send(t, r, discardRequest(session, started.ID)); got.Code != http.StatusConflict {
		t.Fatalf("discard a work that was never published = %d: %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWork(t, r, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish = %d: %s", got.Code, got.Body.String())
	}
	if got := apitest.SaveDetails(t, r, session, started.ID, `{"name":"Renamed","blurb":"New","tags":["new"],"isNsfw":true}`); got.Code != http.StatusNoContent {
		t.Fatalf("edit = %d: %s", got.Code, got.Body.String())
	}
	if got := apitest.Send(t, r, discardRequest(session, started.ID)); got.Code != http.StatusNoContent {
		t.Fatalf("discard = %d: %s", got.Code, got.Body.String())
	}
	if hasDraft(t, pool, started.ID) {
		t.Fatal("discarding left the draft")
	}
	if working := apitest.FetchStartedWork(t, r, session, started.ID); working.Name != "Ilse of the west shelf" {
		t.Fatalf("the owner still sees %q", working.Name)
	}
}

func TestDiscardBringsBackPrivatePrompts(t *testing.T) {
	t.Parallel()
	r, session, _, pool := harness.NewVerifiedUploadRouterWithPool(t, apitest.LumiverseRegistry(t))
	publicID := uuid.New()
	started := apitest.PublishTwoPromptPreset(t, r, session, publicID, uuid.New(), "Answer plainly.", "Keep this hidden.")
	removed := apitest.PartSave{AllowedApps: &[]string{}, Content: json.RawMessage(`{"groups":[],"fragments":[{"id":"` + publicID.String() +
		`","name":"House rule","role":"system","text":"Answer plainly.","enabled":true}]}`)}
	if got := apitest.SavePartWith(t, r, session, started.ID, "prompt_fragments", removed); got.Code != http.StatusOK {
		t.Fatalf("remove the private prompt = %d: %s", got.Code, got.Body.String())
	}
	if got := apitest.Send(t, r, discardRequest(session, started.ID)); got.Code != http.StatusNoContent {
		t.Fatalf("discard = %d: %s", got.Code, got.Body.String())
	}
	if prompts, apps := apitest.PrivatePromptCounts(t, pool, started.ID); prompts != 1 || apps == 0 {
		t.Fatalf("after discarding there are %d private prompts for %d apps", prompts, apps)
	}
}

func TestRestoreLeavesThePage(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)
	started := apitest.StartCharacter(t, r, session)
	apitest.WriteCharacterFloor(t, r, session, started)
	if got := apitest.PublishWork(t, r, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish = %d: %s", got.Code, got.Body.String())
	}
	if got := apitest.SavePart(t, r, session, started.ID, "creator_notes", `{"text":"Newer notes"}`); got.Code != http.StatusOK {
		t.Fatalf("write notes = %d: %s", got.Code, got.Body.String())
	}
	picture := apitest.UploadedImageID(t, r, session, started.ID, "gallery", apitest.PNG(t, 60, 80))
	if got := apitest.SaveDetails(t, r, session, started.ID,
		`{"name":"Renamed","blurb":"Newer","tags":["newer"],"isNsfw":true,"look":{"top":"`+picture+`"}}`); got.Code != http.StatusNoContent {
		t.Fatalf("edit the page = %d: %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, r, session, started.ID, `{}`); got.Code != http.StatusOK {
		t.Fatalf("publish the edit = %d: %s", got.Code, got.Body.String())
	}
	restore := apitest.Authorized(httptest.NewRequest(http.MethodPost,
		"/v1/works/"+started.ID+"/versions/1/restore", nil), session)
	if got := apitest.Send(t, r, restore); got.Code != http.StatusNoContent {
		t.Fatalf("restore = %d: %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, r, session, started.ID, `{}`); got.Code != http.StatusOK {
		t.Fatalf("publish the restored work = %d: %s", got.Code, got.Body.String())
	}
	page := apitest.FetchWorkPage(t, r, "/v1/works/"+started.ID)
	notes := apitest.FetchWork(t, r, nil, started.ID).Parts["creator_notes"].Content
	if page.Name != "Ilse of the west shelf" || page.IsNSFW {
		t.Fatalf("restoring left the newer name or adult answer: %q", page.Name)
	}
	if page.Blurb != "Newer" || len(page.Tags) != 1 || !strings.Contains(string(page.Look), picture) ||
		len(page.Media) != 1 || !strings.Contains(string(notes), "Newer notes") {
		t.Fatalf("restoring changed the page: %+v", page)
	}
}
