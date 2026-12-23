package version_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func downloadPreset(t *testing.T, router http.Handler, workID string) []byte {
	t.Helper()
	response := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/download/"+workID+"/preset_lumiverse", nil))
	if response.Code != http.StatusOK {
		t.Fatalf("download: %d %s", response.Code, response.Body.String())
	}
	return response.Body.Bytes()
}

func waitingChanges(t *testing.T, router http.Handler, session *http.Cookie, workID string) string {
	t.Helper()
	response := apitest.Send(t, router, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/works/"+workID+"?draftedChanges=true", nil), session))
	var page struct {
		UnpublishedChanges string `json:"unpublishedChanges"`
	}
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &page) != nil {
		t.Fatalf("read the drafted changes: %d %s", response.Code, response.Body.String())
	}
	return page.UnpublishedChanges
}

func TestPageChangesWaitForPublishAndMakeNoVersion(t *testing.T) {
	t.Parallel()
	_, router, session, _, pool := harness.NewVerifiedRoutersWithPool(t, 1<<20, api.DefaultDeadlines())
	started := apitest.StartPreset(t, router, session, "lumiverse")
	core := apitest.EditableBlock(apitest.BlockNamed(t, started.Blocks, "preset_core"))
	core.Elements[0].Content = json.RawMessage(`{"groups":[],"fragments":[{"name":"House rule","role":"system","text":"Stay in the scene.","enabled":true}]}`)
	if got := apitest.SaveBlock(t, router, session, started.ID, started.Blocks[0].ID, core); got.Code != http.StatusOK {
		t.Fatalf("save the prompt: %d %s", got.Code, got.Body.String())
	}
	save := func(details string) {
		t.Helper()
		if got := apitest.SaveDetails(t, router, session, started.ID, details); got.Code != http.StatusNoContent {
			t.Fatalf("save the details: %d %s", got.Code, got.Body.String())
		}
	}
	save(`{"name":"Night shift","blurb":"Slow noir.","isNsfw":false}`)
	if got := apitest.PublishWork(t, router, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish: %d %s", got.Code, got.Body.String())
	}
	number := apitest.VersionNumber(t, pool, started.ID)
	before := downloadPreset(t, router, started.ID)

	save(`{"name":"Night shift","blurb":"Rain on glass.","tags":["noir"],"isNsfw":false,"look":{"layout":"banner"}}`)
	if got := apitest.Send(t, router, apitest.Authorized(apitest.MediaUploadRequest(t, started.ID, "avatar", apitest.PNG(t, 30, 40)), session)); got.Code != http.StatusCreated {
		t.Fatalf("upload the cover: %d %s", got.Code, got.Body.String())
	}
	public := apitest.FetchWorkPage(t, router, "/v1/works/"+started.ID)
	if public.Blurb != "Slow noir." || len(public.Tags) != 0 || len(public.Media) != 0 || strings.Contains(string(public.Look), "banner") {
		t.Fatalf("readers see page changes before Publish: %+v", public)
	}
	if got := waitingChanges(t, router, session, started.ID); got != "page" {
		t.Fatalf("a page change waits as %q, want page", got)
	}

	if got := apitest.PublishWorkVersion(t, router, session, started.ID, `{"summary":""}`); got.Code != http.StatusOK {
		t.Fatalf("publish the page: %d %s", got.Code, got.Body.String())
	}
	public = apitest.FetchWorkPage(t, router, "/v1/works/"+started.ID)
	if public.Blurb != "Rain on glass." || len(public.Tags) != 1 || len(public.Media) != 1 || !public.Media[0].IsCover || !strings.Contains(string(public.Look), "banner") {
		t.Fatalf("readers miss the published page: %+v", public)
	}
	if got := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, public.Media[0].DetailURL, nil)); got.Code == http.StatusNotFound {
		t.Fatal("readers cannot load the new cover")
	}
	if got := apitest.VersionNumber(t, pool, started.ID); got != number {
		t.Fatalf("a page change moved the version from %d to %d", number, got)
	}
	if got := waitingChanges(t, router, session, started.ID); got != "" {
		t.Fatalf("a published page still waits as %q", got)
	}

	save(`{"name":"Day shift","blurb":"Rain on glass.","tags":["noir"],"isNsfw":false}`)
	if got := waitingChanges(t, router, session, started.ID); got != "work" {
		t.Fatalf("a new name waits as %q, want work", got)
	}
	if !bytes.Equal(downloadPreset(t, router, started.ID), bytes.Replace(before, []byte("Slow noir."), []byte("Rain on glass."), 1)) {
		t.Fatal("publishing the page changed more of the download than its description")
	}
	if got := apitest.PublishWorkVersion(t, router, session, started.ID, `{"summary":""}`); got.Code != http.StatusOK {
		t.Fatalf("publish the work: %d %s", got.Code, got.Body.String())
	}
	if got := apitest.VersionNumber(t, pool, started.ID); got != number+1 {
		t.Fatalf("a new name moved the version from %d to %d", number, got)
	}
}
