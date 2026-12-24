package connect_test

import (
	"fmt"
	"net/http"
	"slices"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format/extension"
	"github.com/gin-gonic/gin"
)

func linkInstallations(t *testing.T, r *gin.Engine, session *http.Cookie, count int) []apitest.AppCredentials {
	t.Helper()
	connected := make([]apitest.AppCredentials, 0, count)
	for index := range count {
		credentials := apitest.ConnectApp(
			t, r, session, "Lumiverse", fmt.Sprintf("desk %d", index+1),
			[]string{apitest.ReceivePermission, apitest.LibrarySyncPermission},
		)
		apitest.DeclareCapabilities(t, r, credentials.AccessToken, []string{apitest.LumiverseInstalls}, []string{extension.SpindleID})
		connected = append(connected, credentials)
	}
	return connected
}

func installedAppVersions(t *testing.T, r http.Handler, workID string) []string {
	t.Helper()
	return apitest.ReadExtensionPage(t, r, nil, workID).InstalledAppVersions
}

func TestAnExtensionPageListsAnAppVersionOnlyOnceFiveInstallationsReportIt(t *testing.T) {
	t.Parallel()
	r, session, works, _ := harness.NewExtensionRouter(t)
	workID := publishedSpindleExtension(t, r, session, works)
	installs := linkInstallations(t, r, session, 5)

	for _, install := range installs[:4] {
		apitest.ReportLibrary(t, r, install.AccessToken, "1.2.0", workID)
	}
	if versions := installedAppVersions(t, r, workID); len(versions) != 0 {
		t.Fatalf("installed app versions = %v with four installations, want none", versions)
	}

	apitest.ReportLibrary(t, r, installs[4].AccessToken, "1.2.0", workID)
	if versions := installedAppVersions(t, r, workID); !slices.Equal(versions, []string{"1.2.0"}) {
		t.Fatalf("installed app versions = %v with five installations, want [1.2.0]", versions)
	}
}
