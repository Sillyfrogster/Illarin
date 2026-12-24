package connect_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format/extension"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
)

func publishedSpindleExtension(t *testing.T, r http.Handler, session *http.Cookie, works *work.Service) string {
	t.Helper()
	upload := apitest.ExtensionZip(t, map[string]string{
		"spindle.json": apitest.ToolboxManifest, "dist/frontend.js": "export default {}",
	})
	return apitest.PublishExtension(t, r, session, works, "Quiet Toolbox", upload)
}

func TestAnExtensionGoesOnlyToAConnectedAppDeclaringItsAppsInstallCapability(t *testing.T) {
	t.Parallel()
	r, session, works, _ := harness.NewExtensionRouter(t)
	workID := publishedSpindleExtension(t, r, session, works)
	credentials := apitest.ConnectApp(t, r, session, "Lumiverse", "desk", []string{apitest.ReceivePermission, apitest.LibrarySyncPermission})

	for name, capabilities := range map[string][]string{
		"no capability":         {},
		"another app's":         {apitest.SillyTavernInstalls},
		"an unknown capability": {"lumiverse:extension-install", "chat.lumiverse:extension-installer"},
	} {
		apitest.DeclareCapabilities(t, r, credentials.AccessToken, capabilities, []string{extension.SpindleID})
		if state := apitest.WorkConnectedApps(t, r, session, workID).Items[0]; state.CanReceive {
			t.Errorf("%s: the page offers the extension to the connected app", name)
		}
		refused := apitest.SendToApp(t, r, session, workID, credentials.ConnectedApp.ID)
		if refused.Code != http.StatusConflict || !strings.Contains(refused.Body.String(), "does not install extensions") {
			t.Errorf("%s: send = %d %s, want 409 naming the missing capability", name, refused.Code, refused.Body.String())
		}
	}

	apitest.DeclareCapabilities(t, r, credentials.AccessToken, []string{"chat.lumiverse:preset-install", apitest.LumiverseInstalls}, []string{extension.SpindleID})
	if state := apitest.WorkConnectedApps(t, r, session, workID).Items[0]; !state.CanReceive {
		t.Fatal("the page does not offer the extension to a connected app declaring the capability")
	}
	queued := apitest.SendToApp(t, r, session, workID, credentials.ConnectedApp.ID)
	if queued.Code != http.StatusAccepted {
		t.Fatalf("send = %d: %s", queued.Code, queued.Body.String())
	}
	if first := apitest.DecodeResponse[apitest.QueuedSend](t, queued); first.State != "queued" || first.UpdatesInstall {
		t.Fatalf("send = %+v, want a queued first install", first)
	}
}

func TestALibraryEntryAddressMustBeAWebAddress(t *testing.T) {
	t.Parallel()
	r, session, works, _ := harness.NewExtensionRouter(t)
	workID := publishedSpindleExtension(t, r, session, works)
	credentials := apitest.ConnectApp(t, r, session, "Lumiverse", "desk", []string{apitest.ReceivePermission, apitest.LibrarySyncPermission})

	for _, bad := range []string{"javascript:alert(1)", "lumiverse://extensions/x", "/extensions/x", "http://localhost/" + strings.Repeat("a", 600)} {
		rec := apitest.Send(t, r, apitest.AsApp(t, http.MethodPost, "/v1/library/sync", credentials.AccessToken, map[string]any{
			"snapshot": false,
			"entries":  []map[string]any{{"workId": workID, "address": bad}},
		}))
		if rec.Code != http.StatusBadRequest {
			t.Errorf("address %q = %d, want 400: %s", bad, rec.Code, rec.Body.String())
		}
	}
	if state := apitest.WorkConnectedApps(t, r, session, workID).Items[0]; state.InstalledVersion != nil {
		t.Fatal("a refused report still recorded the install")
	}
}
