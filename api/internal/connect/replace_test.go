package connect_test

import (
	"net/http"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/gin-gonic/gin"
)

func linkReplacing(t *testing.T, r *gin.Engine, session *http.Cookie, replaces string) apitest.ConnectedApp {
	t.Helper()
	permissions := []string{apitest.ReceivePermission, apitest.LibrarySyncPermission}
	started, _ := apitest.StartConnection(t, r, apitest.ConnectionStartBody("Paper Lantern", "desk", permissions))
	_, pending := apitest.ReviewConnectionRequest(t, r, session, started.UserCode)
	approved := apitest.Send(t, r, apitest.BrowserRequest(
		t, http.MethodPost, "/v1/connect/requests/"+started.UserCode+"/approve",
		map[string]any{"approvalToken": pending.ApprovalToken, "permissions": permissions, "replaces": replaces},
		session,
	))
	if approved.Code != http.StatusOK {
		t.Fatalf("approve = %d: %s", approved.Code, approved.Body.String())
	}
	polled := apitest.DecodeResponse[apitest.PolledConnection](t, apitest.Poll(t, r, started.DeviceCode))
	if polled.ConnectedApp == nil {
		t.Fatalf("poll = %+v, want a linked app", polled)
	}
	return *polled.ConnectedApp
}

func TestALinkThatReplacesAnotherKeepsItsWaitingWorksAndLibrary(t *testing.T) {
	t.Parallel()
	router, session, pool := harness.NewConnectRouter(t)
	old := apitest.ConnectApp(t, router, session, "Paper Lantern", "desk",
		[]string{apitest.ReceivePermission, apitest.LibrarySyncPermission})
	apitest.DeclareFormats(t, router, old.AccessToken, []string{"test_opaque"})
	workID := apitest.PublishedCharacter(t, router, session)
	syncLibrary(t, router, old.AccessToken, false, []map[string]any{{"workId": workID}}, nil)
	apitest.SendToApp(t, router, session, workID, old.ConnectedApp.ID)
	apitest.Collect(t, router, old.AccessToken, nil)

	linked := linkReplacing(t, router, session, old.ConnectedApp.ID)

	if got := rowCount(t, pool,
		`select count(*) from sends where connected_app_id = $1 and state = 'queued'`, linked.ID); got != 1 {
		t.Errorf("the new link has %d waiting works, want 1", got)
	}
	if got := rowCount(t, pool,
		`select count(*) from app_library_entries where connected_app_id = $1`, linked.ID); got != 1 {
		t.Errorf("the new link has %d library entries, want 1", got)
	}
	if got := apitest.Collect(t, router, old.AccessToken, nil); got.Code != http.StatusUnauthorized {
		t.Errorf("the replaced link still collects: %d", got.Code)
	}
}

func TestALinkCannotReplaceAnotherAccountsApp(t *testing.T) {
	t.Parallel()
	router, session, pool := harness.NewConnectRouter(t)
	other := apitest.AddVerifiedUser(t, router, pool, "other@example.com", "other.reader")
	theirs := apitest.ConnectApp(t, router, other, "Paper Lantern", "desk", []string{apitest.ReceivePermission})

	linkReplacing(t, router, session, theirs.ConnectedApp.ID)

	if got := rowCount(t, pool,
		`select count(*) from connected_apps where id = $1 and revoked_at is null`, theirs.ConnectedApp.ID); got != 1 {
		t.Fatal("linking ended an app that belongs to someone else")
	}
}
