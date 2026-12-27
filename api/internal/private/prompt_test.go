package private_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/google/uuid"
)

func TestPublicPresetHidesPrivateText(t *testing.T) {
	t.Parallel()
	router, session, _ := harness.NewConnectRouter(t)
	started := apitest.StartPreset(t, router, session)
	core := apitest.PartSave{Content: started.Parts["prompt_fragments"].Content}
	groupID := uuid.NewString()
	const privateText = "disclosure-canary-7bb627e4"
	core.Content = json.RawMessage(`{
		"groups":[{"id":"` + groupID + `","name":"Reasoning"}],
		"fragments":[
			{"name":"Visible shape","role":"user","placement":"pre_history","text":"Public prompt.","enabled":true,"groupId":"` + groupID + `"},
			{"name":"Private shape","role":"assistant","placement":"post_history","text":"` + privateText + `","private":true,"enabled":false,"groupId":"` + groupID + `"}
		]
	}`)
	if got := apitest.SavePartWith(t, router, session, started.ID, "prompt_fragments", core); got.Code != http.StatusOK {
		t.Fatalf("save private prompt status = %d, want 200: %s", got.Code, got.Body.String())
	}
	if got := apitest.SaveDetails(t, router, session, started.ID, `{"name":"Reader-safe preset","blurb":"","isNsfw":false}`); got.Code != http.StatusNoContent {
		t.Fatalf("save details status = %d, want 204: %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWork(t, router, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish status = %d, want 200: %s", got.Code, got.Body.String())
	}

	reader := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/v1/works/"+started.ID, nil))
	if reader.Code != http.StatusOK {
		t.Fatalf("reader page status = %d, want 200: %s", reader.Code, reader.Body.String())
	}
	publicBody := reader.Body.String()
	if strings.Contains(publicBody, privateText) {
		t.Fatal("the complete reader response contains private text")
	}
	for _, visible := range []string{
		`"hasPrivatePrompts":true`,
		`"name":"Private shape"`, `"role":"assistant"`,
		`"placement":"post_history"`, `"private":true`,
		`"enabled":false`, `"groupId":"` + groupID + `"`, `"text":""`,
		`"downloads":[]`,
	} {
		if !strings.Contains(publicBody, visible) {
			t.Errorf("reader response is missing %s: %s", visible, publicBody)
		}
	}

	strangerSession := apitest.SignUp(t, router, "reader@example.com", "signed.reader")
	stranger := apitest.Send(t, router, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/works/"+started.ID, nil), strangerSession,
	))
	if stranger.Code != http.StatusOK || strings.Contains(stranger.Body.String(), privateText) {
		t.Fatalf("signed-in reader response = %d %s", stranger.Code, stranger.Body.String())
	}

	search := apitest.Send(t, router, httptest.NewRequest(
		http.MethodGet, "/v1/works?q="+privateText, nil,
	))
	if search.Code != http.StatusOK {
		t.Fatalf("search status = %d, want 200: %s", search.Code, search.Body.String())
	}
	var results struct {
		Items []json.RawMessage `json:"items"`
	}
	if err := json.Unmarshal(search.Body.Bytes(), &results); err != nil {
		t.Fatalf("decode search response: %v", err)
	}
	if len(results.Items) != 0 || strings.Contains(search.Body.String(), privateText) {
		t.Fatalf("private text matched or appeared in search: %s", search.Body.String())
	}
}

func TestPrivatePresetHasNoDownloads(t *testing.T) {
	t.Parallel()
	router, session, pool := harness.NewConnectRouter(t)
	started := apitest.StartPreset(t, router, session)
	if len(started.Downloads) == 0 {
		t.Fatal("the ordinary preset has no download to keep private")
	}
	const privateText = "ordinary-export-canary-86fd7431"
	workID := apitest.PublishPrivatePromptPreset(t, router, session, "No ordinary exports", privateText)

	for _, target := range started.Downloads {
		response := apitest.Send(t, router, httptest.NewRequest(
			http.MethodGet, "/download/"+workID+"/"+target.Format, nil,
		))
		if response.Code != http.StatusNotFound {
			t.Errorf("%s export status = %d, want 404", target.Format, response.Code)
		}
		if response.Body.String() != `{"error":"no such download"}` ||
			strings.Contains(response.Body.String(), privateText) {
			t.Errorf("%s export refusal = %s", target.Format, response.Body.String())
		}
		for _, header := range []string{
			"Content-Disposition", "X-Accel-Redirect", "X-Illarin-Format",
		} {
			if value := response.Header().Get(header); value != "" {
				t.Errorf("%s export set %s to %q", target.Format, header, value)
			}
		}
	}

	var events int
	if err := pool.QueryRow(t.Context(),
		`select count(*) from download_records where work_id = $1`, workID,
	).Scan(&events); err != nil {
		t.Fatalf("count refused download records: %v", err)
	}
	if events != 0 {
		t.Fatalf("refused ordinary exports recorded %d download records", events)
	}
}

func TestPrivateOriginalIsRefused(t *testing.T) {
	t.Parallel()
	router, ownerSession, works, pool := harness.NewVerifiedUploadRouterWithPool(
		t, apitest.LumiverseRegistry(t),
	)
	metadata := apitest.ExampleMetadata("Private original")
	metadata["filename"] = "private-original.json"
	finished := apitest.UploadAndFinish(t, router, ownerSession, works, metadata, []byte(apitest.KeyedPrivatePreset))
	workID := apitest.WorkIDFromUpload(t, finished)
	readerSession := apitest.SignUp(t, router, "original-reader@example.com", "original.reader")

	for name, request := range map[string]*http.Request{
		"signed out": httptest.NewRequest(http.MethodGet, "/download/"+workID, nil),
		"non-owner": apitest.Authorized(
			httptest.NewRequest(http.MethodGet, "/download/"+workID, nil), readerSession,
		),
		"owner": apitest.Authorized(
			httptest.NewRequest(http.MethodGet, "/download/"+workID, nil), ownerSession,
		),
	} {
		response := apitest.Send(t, router, request)
		if response.Code != http.StatusNotFound || response.Header().Get("X-Accel-Redirect") != "" ||
			strings.Contains(response.Body.String(), "Exact private prompt.") {
			t.Errorf("%s source response = %d, headers %v, body %s",
				name, response.Code, response.Header(), response.Body.String())
		}
	}

	removed := apitest.PartSave{Content: json.RawMessage(
		`{"groups":[],"fragments":[{"name":"Public","role":"system","text":"All that is left.","enabled":true}]}`)}
	if got := apitest.SavePartWith(t, router, ownerSession, workID, "prompt_fragments", removed); got.Code != http.StatusOK {
		t.Fatalf("remove the private prompt: %d %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, router, ownerSession, workID, `{}`); got.Code != http.StatusOK {
		t.Fatalf("publish without it: %d %s", got.Code, got.Body.String())
	}
	after := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/download/"+workID, nil))
	if after.Code != http.StatusNotFound || after.Header().Get("X-Accel-Redirect") != "" {
		t.Fatalf("the file that still holds a removed private prompt = %d %v", after.Code, after.Header())
	}
	if events := apitest.DownloadRecordCount(t, pool, "owner"); events != 0 {
		t.Fatalf("refused files recorded %d downloads, want 0", events)
	}
}

func TestReplacementDropsPrivatePrompts(t *testing.T) {
	t.Parallel()
	_, router, session, works, pool := harness.NewVerifiedRoutersWithPool(t, 1<<20, api.DefaultDeadlines())
	started := apitest.StartPreset(t, router, session)
	core := apitest.PartSave{Content: started.Parts["prompt_fragments"].Content}
	core.Content = json.RawMessage(`{"groups":[],"fragments":[
		{"name":"Old private prompt","role":"system","text":"Private text with an old owner.","private":true,"enabled":true}
	]}`)
	if response := apitest.SavePartWith(t, router, session, started.ID, "prompt_fragments", core); response.Code != http.StatusOK {
		t.Fatalf("save private prompt: %d %s", response.Code, response.Body.String())
	}

	replacement := []byte(`{
		"schemaVersion": 1,
		"name": "Replacement preset",
		"blocks": [
			{"id":"new-public-prompt","name":"New public prompt","role":"system","content":"Public replacement text.","enabled":true}
		]
	}`)
	accepted := apitest.Send(t, router, apitest.Authorized(
		apitest.OriginalFileRequest(t, started.ID, "replacement.json", replacement), session,
	))
	if accepted.Code != http.StatusAccepted {
		t.Fatalf("replacement upload status = %d, want 202: %s", accepted.Code, accepted.Body.String())
	}
	if processed, err := apitest.Uploads(works).ProcessNextUpload(t.Context()); err != nil || !processed {
		t.Fatalf("process replacement = %t, %v; want true, nil", processed, err)
	}
	apitest.AcceptReplacementPreview(t, router, session, started.ID, accepted.Header().Get("Location"), true)
	updated := apitest.PollUploadWork(t, router, session, accepted.Header().Get("Location"))
	if updated.ID != started.ID {
		t.Fatalf("replacement work = %s, want %s", updated.ID, started.ID)
	}
	if payloads := apitest.PrivatePromptCount(t, pool, started.ID); payloads != 0 {
		t.Fatalf("after replacement: %d private prompts, want none", payloads)
	}
	owner := apitest.FetchStartedWork(t, router, session, started.ID)
	if owner.HasPrivatePrompts {
		t.Fatal("the replaced preset still says it has private prompts")
	}
}
