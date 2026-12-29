package upload_test

import (
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format/extension"
)

func TestSpindleArchiveUnchanged(t *testing.T) {
	t.Parallel()
	r, session, works, pool := harness.NewExtensionRouter(t)
	upload := apitest.ExtensionZip(t, map[string]string{
		"spindle.json": apitest.ToolboxManifest, "dist/frontend.js": "export default {}",
	})
	workID := apitest.UploadExtension(t, r, session, works, upload)

	page := apitest.ReadExtensionPage(t, r, session, workID)
	if page.Type != "extension" || page.Identifier == nil || *page.Identifier != "quiet_toolbox" {
		t.Fatalf("page type %q identifier %v, want an extension showing quiet_toolbox", page.Type, page.Identifier)
	}
	if len(page.Parts) == 0 {
		t.Fatal("the archive's permissions and source are not on the page")
	}
	for role, part := range page.Parts {
		if !part.FromFile {
			t.Errorf("%s is not from the file", role)
		}
	}

	started := apitest.FetchStartedWork(t, r, session, workID)
	edited := apitest.PartSave{Content: started.Parts["extension_details"].Content}
	edited.Content = json.RawMessage(`{"fields":[{"name":"Version","value":"9.9.9"}]}`)
	refused := apitest.SavePartWith(t, r, session, workID, "extension_details", edited)
	if refused.Code != http.StatusBadRequest || !strings.Contains(refused.Body.String(), "archive") {
		t.Fatalf("edit an element from the file = %d %s, want a refusal naming the archive", refused.Code, refused.Body.String())
	}

	if saved := apitest.SaveDetails(t, r, session, workID,
		`{"name":"A Renamed Toolbox","blurb":"","isNsfw":false}`); saved.Code != http.StatusNoContent {
		t.Fatalf("save details = %d: %s", saved.Code, saved.Body.String())
	}
	if published := apitest.PublishWork(t, r, session, workID); published.Code != http.StatusOK {
		t.Fatalf("publish the extension = %d: %s", published.Code, published.Body.String())
	}

	menu := apitest.DownloadMenu(t, r, nil, workID)
	if len(menu) != 1 || menu[0].Format != extension.SpindleID || len(menu[0].Roles) != 0 {
		t.Fatalf("download menu = %+v, want the archive with no loss report", menu)
	}
	download := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/download/"+workID+"/"+extension.SpindleID, nil))
	if download.Code != http.StatusOK || download.Header().Get("Content-Type") != "application/zip" {
		t.Fatalf("download = %d %q: %s", download.Code, download.Header().Get("Content-Type"), download.Body.String())
	}
	assertSameBytes(t, "download", download.Body.Bytes(), upload)

	credentials := apitest.ConnectApp(t, r, session, "Lumiverse", "desk", []string{apitest.ReceivePermission})
	apitest.DeclareCapabilities(t, r, credentials.AccessToken, []string{apitest.LumiverseInstalls}, []string{extension.SpindleID})
	if queued := apitest.SendToApp(t, r, session, workID, credentials.ConnectedApp.ID); queued.Code != http.StatusAccepted {
		t.Fatalf("send to the connected app = %d: %s", queued.Code, queued.Body.String())
	}
	work := apitest.DecodeResponse[apitest.CollectedSends](t, apitest.Collect(t, r, credentials.AccessToken, nil)).Sends[0]
	if work.Format != extension.SpindleID || work.Type != "extension" {
		t.Fatalf("send = %+v, want the Spindle archive", work)
	}
	fetched := apitest.FetchSigned(t, r, work.Files[0].URL)
	if fetched.Code != http.StatusOK {
		t.Fatalf("fetch the send = %d: %s", fetched.Code, fetched.Body.String())
	}
	assertSameBytes(t, "delivery", fetched.Body.Bytes(), upload)

	if lumiverse := browsedIDs(t, r, "/v1/works?type=extension&app=lumiverse"); !strings.Contains(lumiverse, workID) {
		t.Errorf("browsing Lumiverse extensions did not find the work: %s", lumiverse)
	}
	if tavern := browsedIDs(t, r, "/v1/works?type=extension&app=sillytavern"); strings.Contains(tavern, workID) {
		t.Errorf("browsing SillyTavern extensions found a Spindle extension: %s", tavern)
	}
	if number := apitest.VersionNumber(t, pool, workID); number != 1 {
		t.Errorf("a listing edit moved the version number to %d", number)
	}
}

func TestNewUploadWearsSavedStyle(t *testing.T) {
	t.Parallel()
	r, session, works, pool := harness.NewExtensionRouter(t)
	if _, err := pool.Exec(t.Context(), `
		insert into saved_styles (id, user_id, name, style, for_new) select gen_random_uuid(), id, 'Mine', '{"layout":"banner"}', true from users
	`); err != nil {
		t.Fatal(err)
	}
	workID := apitest.UploadExtension(t, r, session, works, apitest.ExtensionZip(t, map[string]string{
		"spindle.json": apitest.ToolboxManifest, "dist/frontend.js": "export default {}", "README.md": "# Toolbox\n\nHow to use it.",
	}))
	var layout string
	var sections int
	if err := pool.QueryRow(t.Context(), `
		select look ->> 'layout', jsonb_array_length(look -> 'added') from work_versions where work_id = $1
	`, workID).Scan(&layout, &sections); err != nil {
		t.Fatal(err)
	}
	if layout != "banner" || sections == 0 {
		t.Errorf("the new page has layout %q and %d README sections", layout, sections)
	}
}

func TestSillyTavernArchiveUnchanged(t *testing.T) {
	t.Parallel()
	r, session, works, _ := harness.NewExtensionRouter(t)
	library := apitest.ExtensionZip(t, map[string]string{
		"manifest.json": `{"display_name":"LALib","js":"index.js","author":"A developer",` +
			`"homePage":"https://github.com/example/SillyTavern-LALib"}`,
		"index.js": "",
	})
	libraryID := apitest.PublishExtension(t, r, session, works, "LALib", library)

	upload := apitest.ExtensionZip(t, map[string]string{
		"manifest.json": `{"display_name":"Custom Sliders","js":"dist/index.js","author":"A developer",` +
			`"version":"1.0.0","homePage":"https://github.com/example/Extension-CustomSliders",` +
			`"dependencies":["third-party/SillyTavern-LALib","vectors"]}`,
		"dist/index.js": "export {}",
	})
	workID := apitest.PublishExtension(t, r, session, works, "Custom Sliders", upload)

	page := apitest.ReadExtensionPage(t, r, nil, workID)
	if page.Identifier == nil || *page.Identifier != "Extension-CustomSliders" {
		t.Fatalf("identifier = %v, want the folder SillyTavern clones into", page.Identifier)
	}
	for role, part := range page.Parts {
		if !part.FromFile {
			t.Errorf("%s is not from the file", role)
		}
	}
	if _, held := page.Parts["extension_granted_permissions"]; held {
		t.Fatal("a SillyTavern extension shows permissions")
	}
	dependencies := page.ExtensionDependencies
	if len(dependencies) != 2 || dependencies[0].Name != "third-party/SillyTavern-LALib" || dependencies[1].Name != "vectors" {
		t.Fatalf("dependencies = %+v, want both names in manifest order", dependencies)
	}
	if len(dependencies[0].Works) != 1 || dependencies[0].Works[0].ID != libraryID || dependencies[0].Works[0].Name != "LALib" {
		t.Errorf("third-party/SillyTavern-LALib links to %+v, want the LALib work", dependencies[0].Works)
	}
	if len(dependencies[1].Works) != 0 {
		t.Errorf("the built-in vectors links to %+v, want the bare name", dependencies[1].Works)
	}

	menu := apitest.DownloadMenu(t, r, nil, workID)
	if len(menu) != 1 || menu[0].Format != extension.SillyTavernID || len(menu[0].Roles) != 0 {
		t.Fatalf("download menu = %+v, want the archive with no loss report", menu)
	}
	download := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/download/"+workID+"/"+extension.SillyTavernID, nil))
	if download.Code != http.StatusOK {
		t.Fatalf("download = %d: %s", download.Code, download.Body.String())
	}
	assertSameBytes(t, "download", download.Body.Bytes(), upload)

	if tavern := browsedIDs(t, r, "/v1/works?type=extension&app=sillytavern"); !strings.Contains(tavern, workID) {
		t.Errorf("browsing SillyTavern extensions did not find the work: %s", tavern)
	}
	if lumiverse := browsedIDs(t, r, "/v1/works?type=extension&app=lumiverse"); strings.Contains(lumiverse, workID) {
		t.Errorf("browsing Lumiverse extensions found a SillyTavern extension: %s", lumiverse)
	}
}

func TestBadExtensionRefused(t *testing.T) {
	t.Parallel()
	cases := map[string]struct {
		files  map[string]string
		reason string
	}{
		"unsafe path": {
			files:  map[string]string{"spindle.json": apitest.ToolboxManifest, "dist/frontend.js": "", "../escape.js": ""},
			reason: "safety_violation",
		},
		"invalid identifier": {
			files: map[string]string{
				"spindle.json":     strings.Replace(apitest.ToolboxManifest, "quiet_toolbox", "Quiet-Toolbox", 1),
				"dist/frontend.js": "",
			},
			reason: "malformed_input",
		},
		"manifest beside other files in a folder": {
			files: map[string]string{
				"README.md": "", "packages/quiet/spindle.json": apitest.ToolboxManifest, "packages/quiet/dist/frontend.js": "",
			},
			reason: "malformed_input",
		},
		"both manifests": {
			files: map[string]string{
				"spindle.json": apitest.ToolboxManifest, "dist/frontend.js": "",
				"manifest.json": `{"display_name":"Quiet","js":"index.js","author":"A developer"}`, "index.js": "",
			},
			reason: "malformed_input",
		},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			r, session, works, _ := harness.NewExtensionRouter(t)
			metadata := apitest.ExampleMetadata("Quiet Toolbox")
			metadata["filename"] = "toolbox.zip"
			finished := apitest.UploadAndFinish(t, r, session, works, metadata, apitest.ExtensionZip(t, tc.files))
			var operation struct {
				Status  string `json:"status"`
				Failure *struct {
					Reason string `json:"reason"`
				} `json:"failure"`
			}
			if err := json.Unmarshal(finished.Body.Bytes(), &operation); err != nil {
				t.Fatalf("decode the upload: %v", err)
			}
			if operation.Status != "failed" || operation.Failure == nil || operation.Failure.Reason != tc.reason {
				t.Fatalf("upload = %s, want failed with %s", finished.Body.String(), tc.reason)
			}
		})
	}
}

func browsedIDs(t *testing.T, r http.Handler, path string) string {
	t.Helper()
	response := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, path, nil))
	if response.Code != http.StatusOK {
		t.Fatalf("browse %s = %d: %s", path, response.Code, response.Body.String())
	}
	return response.Body.String()
}

func assertSameBytes(t *testing.T, what string, got, want []byte) {
	t.Helper()
	if sha256.Sum256(got) != sha256.Sum256(want) {
		t.Fatalf("%s has %d bytes that differ from the %d uploaded", what, len(got), len(want))
	}
}
