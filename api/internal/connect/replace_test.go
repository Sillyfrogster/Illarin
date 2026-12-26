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

func TestReplacedLinkKeepsItsWorks(t *testing.T) {
	t.Parallel()
	router, session, pool := harness.NewConnectRouter(t)
	old := apitest.ConnectApp(t, router, session, "Paper Lantern", "desk",
		[]string{apitest.ReceivePermission, apitest.LibrarySyncPermission})
	apitest.DeclareFormats(t, router, old.AccessToken, []string{"test_opaque"})
	workID := apitest.PublishedCharacter(t, router, session)
	syncLibrary(t, router, old.AccessToken, false, []map[string]any{{"workId": workID}}, nil)
	apitest.SendToApp(t, router, session, workID, old.ConnectedApp.ID)
	arrived := apitest.PublishedCharacter(t, router, session)
	apitest.SendToApp(t, router, session, arrived, old.ConnectedApp.ID)
	for _, one := range collected(t, router, old.AccessToken) {
		if one.WorkID == arrived {
			apitest.Collect(t, router, old.AccessToken, []string{one.ID})
		}
	}

	linked := linkReplacing(t, router, session, old.ConnectedApp.ID)

	if got := rowCount(t, pool,
		`select count(*) from sends where connected_app_id = $1 and state = 'queued'`, linked.ID); got != 1 {
		t.Errorf("the new link has %d waiting works, want 1", got)
	}
	if got := rowCount(t, pool,
		`select count(*) from app_library_entries where connected_app_id = $1`, linked.ID); got != 1 {
		t.Errorf("the new link has %d library entries, want 1", got)
	}
	if got := rowCount(t, pool,
		`select count(*) from delivered_works where connected_app_id = $1`, linked.ID); got != 1 {
		t.Errorf("the new link remembers %d deliveries, want 1", got)
	}
	if got := apitest.Collect(t, router, old.AccessToken, nil); got.Code != http.StatusUnauthorized {
		t.Errorf("the replaced link still collects: %d", got.Code)
	}
}

func TestCannotReplaceAnothersApp(t *testing.T) {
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

func TestAppNamesItsOldLink(t *testing.T) {
	t.Parallel()
	router, session, pool := harness.NewConnectRouter(t)
	other := apitest.AddVerifiedUser(t, router, pool, "other@example.com", "other.reader")
	mine := apitest.ConnectApp(t, router, session, "Paper Lantern", "old name", []string{})
	otherApp := apitest.ConnectApp(t, router, session, "Glass Harbor", "desk", []string{})
	theirs := apitest.ConnectApp(t, router, other, "Paper Lantern", "desk", []string{})

	for _, test := range []struct {
		name, id string
		want     int
	}{
		{"its own", mine.ConnectedApp.ID, 1},
		{"someone else's", theirs.ConnectedApp.ID, 0},
		{"another app's", otherApp.ConnectedApp.ID, 0},
		{"an unknown one", "00000000-0000-4000-8000-000000000001", 0},
	} {
		body := apitest.ConnectionStartBody("Paper Lantern", "new name", []string{})
		body["replaces"] = test.id
		started, _ := apitest.StartConnection(t, router, body)
		_, pending := apitest.ReviewConnectionRequest(t, router, session, started.UserCode)
		if len(pending.Linked) != test.want {
			t.Fatalf("app naming %s offers %+v, want %d links", test.name, pending.Linked, test.want)
		}
		if test.want == 1 && (pending.Linked[0].ID != test.id || !pending.Linked[0].NamedByApp) {
			t.Errorf("offered link = %+v, want the one the app named", pending.Linked[0])
		}
	}
}
