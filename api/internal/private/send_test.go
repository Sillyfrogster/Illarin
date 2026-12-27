package private_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format/modules"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

const ordinaryPreset = `{
	"schemaVersion": 1,
	"name": "Ordinary preset",
	"blocks": [
		{"id":"public","name":"Public","role":"system","content":"Visible prompt.","enabled":true}
	]
}`

func settledSend(t *testing.T, pool *pgxpool.Pool, workID string) (string, string) {
	t.Helper()
	var state, reason string
	if err := pool.QueryRow(context.Background(),
		`select state, coalesce(settled_reason, '') from sends where work_id = $1`,
		workID,
	).Scan(&state, &reason); err != nil {
		t.Fatalf("read the send: %v", err)
	}
	return state, reason
}

// newOrdinarySend queues a preset with no private prompts and returns a way to make them private
func newOrdinarySend(t *testing.T) (r *gin.Engine, token string, pool *pgxpool.Pool, workID string, makePrivate func()) {
	t.Helper()
	router, session, works, pool := harness.NewVerifiedUploadRouterWithPool(t, apitest.Registry(t))
	metadata := apitest.ExampleMetadata("Ordinary preset")
	metadata["filename"] = "ordinary.json"
	workID = apitest.WorkIDFromUpload(
		t, apitest.UploadAndFinish(t, router, session, works, metadata, []byte(ordinaryPreset)),
	)
	credentials := apitest.ConnectApp(t, router, session, "Paper Lantern", "desk", []string{apitest.ReceivePermission})
	apitest.DeclareFormats(t, router, credentials.AccessToken, []string{"invented_by_the_client"})
	if queued := apitest.SendToApp(t, router, session, workID, credentials.ConnectedApp.ID); queued.Code != http.StatusAccepted {
		t.Fatalf("queue status = %d, want 202: %s", queued.Code, queued.Body.String())
	}
	return router, credentials.AccessToken, pool, workID, func() {
		t.Helper()
		prompts := apitest.FetchStartedWork(t, router, session, workID).Parts["prompt_fragments"]
		private := apitest.MakeEveryFragmentPrivate(t, prompts.Content)
		if got := apitest.SavePartWith(t, router, session, workID, "prompt_fragments", private); got.Code != http.StatusOK {
			t.Fatalf("make the prompt private status = %d, want 200: %s", got.Code, got.Body.String())
		}
		if got := apitest.PublishWorkVersion(t, router, session, workID, `{}`); got.Code != http.StatusOK {
			t.Fatalf("publish the private prompt status = %d, want 200: %s", got.Code, got.Body.String())
		}
	}
}

func TestPrivatePromptStopsWaitingSend(t *testing.T) {
	t.Parallel()
	router, token, pool, workID, makePrivate := newOrdinarySend(t)
	makePrivate()

	if rec := apitest.Collect(t, router, token, nil); rec.Code != http.StatusNoContent {
		t.Fatalf("collect status = %d, want 204: %s", rec.Code, rec.Body.String())
	}
	if state, reason := settledSend(t, pool, workID); state != "failed" || reason != "unsupported" {
		t.Fatalf("send = %s/%s, want failed/unsupported", state, reason)
	}
	if got := apitest.DownloadRecordCount(t, pool, "app"); got != 0 {
		t.Fatalf("a stopped send recorded %d downloads, want 0", got)
	}
}

func TestAppNameGrantsNoPrivatePrompts(t *testing.T) {
	t.Parallel()
	router, session, _ := harness.NewConnectRouter(t)
	workID := apitest.PublishPrivatePromptPreset(t, router, session, "Named app preset", "Only for linked apps.")
	borrowedName := apitest.ConnectApp(t, router, session, "Lumiverse", "desk", []string{apitest.ReceivePermission})
	apitest.DeclareFormats(t, router, borrowedName.AccessToken, []string{"invented_by_the_client"})
	otherName := apitest.ConnectApp(t, router, session, "Some Other App", "tablet", []string{apitest.ReceivePermission})
	apitest.DeclareFormats(t, router, otherName.AccessToken, []string{"preset_lumiverse"})

	offered := map[string]bool{}
	for _, state := range apitest.WorkConnectedApps(t, router, session, workID).Items {
		offered[state.ConnectedAppID] = state.CanReceive
	}

	if offered[borrowedName.ConnectedApp.ID] {
		t.Fatal("a connected app calling itself Lumiverse was offered a private prompt preset")
	}
	if !offered[otherName.ConnectedApp.ID] {
		t.Fatal("a connected app that opens the preset was not offered a private prompt preset")
	}
	if got := apitest.SendToApp(t, router, session, workID, borrowedName.ConnectedApp.ID); got.Code != http.StatusConflict {
		t.Fatalf("queue by borrowed name = %d, want 409: %s", got.Code, got.Body.String())
	}
	if got := apitest.SendToApp(t, router, session, workID, otherName.ConnectedApp.ID); got.Code != http.StatusAccepted {
		t.Fatalf("queue by accepted format = %d, want 202: %s", got.Code, got.Body.String())
	}
	work := apitest.DecodeResponse[apitest.CollectedSends](t, apitest.Collect(t, router, otherName.AccessToken, nil)).Sends[0]
	if work.Format != "preset_lumiverse" {
		t.Fatalf("released format = %q, want preset_lumiverse", work.Format)
	}
	file := apitest.FetchSigned(t, router, work.Files[0].URL)
	if file.Code != http.StatusOK || file.Header().Get("Cache-Control") != "private, no-store" {
		t.Fatalf("file = %d, cache policy %q", file.Code, file.Header().Get("Cache-Control"))
	}
	if body := file.Body.String(); !strings.Contains(body, "Only for linked apps.") || !strings.Contains(body, `"sealed":true`) {
		t.Fatalf("the app did not get the whole preset with its prompt sealed: %s", body)
	}
}

func TestReadersAppGetsPrivatePrompts(t *testing.T) {
	t.Parallel()
	router, session, works, pool := harness.NewVerifiedUploadRouterWithPool(t, apitest.Registry(t))
	metadata := apitest.ExampleMetadata("Keyed private prompt preset")
	metadata["filename"] = "keyed.json"
	workID := apitest.WorkIDFromUpload(
		t, apitest.UploadAndFinish(t, router, session, works, metadata, []byte(apitest.KeyedPrivatePreset)),
	)
	reader := apitest.AddVerifiedUser(t, router, pool, "reader@example.com", "reader.creator")
	credentials := apitest.ConnectApp(t, router, reader, "Lumiverse", "reader desk", []string{apitest.ReceivePermission})
	apitest.DeclareFormats(t, router, credentials.AccessToken, []string{"preset_lumiverse"})

	if queued := apitest.SendToApp(t, router, reader, workID, credentials.ConnectedApp.ID); queued.Code != http.StatusAccepted {
		t.Fatalf("a reader could not queue the preset: %d %s", queued.Code, queued.Body.String())
	}
	if before := apitest.DownloadRecordCount(t, pool, "app"); before != 0 {
		t.Fatalf("queueing recorded %d downloads, want 0", before)
	}
	work := apitest.DecodeResponse[apitest.CollectedSends](t, apitest.Collect(t, router, credentials.AccessToken, nil)).Sends[0]
	artifact := apitest.FetchSigned(t, router, work.Files[0].URL)

	if artifact.Code != http.StatusOK {
		t.Fatalf("artifact status = %d, want 200: %s", artifact.Code, artifact.Body.String())
	}
	if !strings.Contains(artifact.Body.String(), "Exact private prompt.") {
		t.Fatal("a reader's connected app did not receive the complete preset")
	}
	if got := apitest.DownloadRecordCount(t, pool, "app"); got != 1 {
		t.Fatalf("the handoff recorded %d downloads, want 1", got)
	}
	if got := apitest.Collect(t, router, credentials.AccessToken, []string{work.ID}); got.Code != http.StatusNoContent {
		t.Fatalf("acknowledge status = %d, want 204: %s", got.Code, got.Body.String())
	}
}

func TestSillyTavernGetsPrivatePrompts(t *testing.T) {
	t.Parallel()
	registry, err := modules.Registry()
	if err != nil {
		t.Fatal(err)
	}
	router, session, works, _ := harness.NewVerifiedUploadRouterWithPool(t, registry)
	metadata := apitest.ExampleMetadata("Tavern preset")
	metadata["filename"] = "tavern.json"
	workID := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, router, session, works, metadata, []byte(`{
		"temperature": 1,
		"prompts": [{"identifier":"main","name":"Main","role":"system","content":"Speak softly."}],
		"prompt_order": [{"character_id":100001,"order":[{"identifier":"main","enabled":true}]}]
	}`)))
	prompts := apitest.FetchStartedWork(t, router, session, workID).Parts["prompt_fragments"]
	if got := apitest.SavePartWith(t, router, session, workID, "prompt_fragments",
		apitest.MakeEveryFragmentPrivate(t, prompts.Content)); got.Code != http.StatusOK {
		t.Fatalf("make the prompt private: %d %s", got.Code, got.Body.String())
	}
	if got := apitest.PublishWorkVersion(t, router, session, workID, `{}`); got.Code != http.StatusOK {
		t.Fatalf("publish the private prompt: %d %s", got.Code, got.Body.String())
	}
	page := apitest.FetchWork(t, router, nil, workID)
	if len(page.Downloads) != 0 || len(page.AppFormats) != 1 || page.AppFormats[0].ID != "sillytavern" {
		t.Fatalf("the page offers downloads %v and apps %v, want only SillyTavern by sending", page.Downloads, page.AppFormats)
	}

	app := apitest.ConnectApp(t, router, session, "SillyTavern", "desk", []string{apitest.ReceivePermission})
	apitest.DeclareFormats(t, router, app.AccessToken, []string{"preset_sillytavern"})
	if got := apitest.SendToApp(t, router, session, workID, app.ConnectedApp.ID); got.Code != http.StatusAccepted {
		t.Fatalf("send = %d, want 202: %s", got.Code, got.Body.String())
	}
	sent := apitest.DecodeResponse[apitest.CollectedSends](t, apitest.Collect(t, router, app.AccessToken, nil)).Sends[0]
	if file := apitest.FetchSigned(t, router, sent.Files[0].URL); !strings.Contains(file.Body.String(), "Speak softly.") {
		t.Fatalf("SillyTavern did not get the private prompt: %d %s", file.Code, file.Body.String())
	}
}
