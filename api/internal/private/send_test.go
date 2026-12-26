package private_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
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
		core := apitest.BlockNamed(t, apitest.FetchStartedWork(t, router, session, workID).Blocks, "preset_core")
		private := apitest.MakeEveryFragmentPrivate(t, apitest.EditableBlock(core), []string{"lumiverse"})
		if got := apitest.SaveBlock(t, router, session, workID, core.ID, private); got.Code != http.StatusOK {
			t.Fatalf("make the prompt private status = %d, want 200: %s", got.Code, got.Body.String())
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

func TestPrivatePromptEndsOldFileLink(t *testing.T) {
	t.Parallel()
	router, token, pool, _, makePrivate := newOrdinarySend(t)
	sent := apitest.DecodeResponse[apitest.CollectedSends](t, apitest.Collect(t, router, token, nil)).Sends[0]
	makePrivate()

	fetched := apitest.FetchSigned(t, router, sent.Files[0].URL)
	if fetched.Code != http.StatusNotFound || fetched.Header().Get("X-Accel-Redirect") != "" {
		t.Fatalf("fetch after making it private = %d %v, want 404", fetched.Code, fetched.Header())
	}
	if got := apitest.DownloadRecordCount(t, pool, "app"); got != 0 {
		t.Fatalf("a refused file recorded %d downloads, want 0", got)
	}
}

func TestAppNameGrantsNoPrivatePrompts(t *testing.T) {
	t.Parallel()
	router, session, _ := harness.NewConnectRouter(t)
	workID := apitest.PublishPrivatePromptPreset(t, router, session, "Named app preset", "Private for allowed apps only.")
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
		t.Fatal("a connected app accepting the allowed format was not offered a private prompt preset")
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
	if body := file.Body.String(); !strings.Contains(body, "Private for allowed apps only.") || strings.Contains(body, `"private"`) {
		t.Fatalf("the app did not get one ordinary complete preset: %s", body)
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
		t.Fatal("a reader's allowed connected app did not receive the complete preset")
	}
	if got := apitest.DownloadRecordCount(t, pool, "app"); got != 1 {
		t.Fatalf("the handoff recorded %d downloads, want 1", got)
	}
	if got := apitest.Collect(t, router, credentials.AccessToken, []string{work.ID}); got.Code != http.StatusNoContent {
		t.Fatalf("acknowledge status = %d, want 204: %s", got.Code, got.Body.String())
	}
}
