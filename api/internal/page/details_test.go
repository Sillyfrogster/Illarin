package page_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
)

func startDetailsWork(
	t *testing.T,
	r http.Handler,
	session *http.Cookie,
	workType string,
) apitest.StartedWork {
	t.Helper()
	body := fmt.Sprintf(`{"type":%q}`, workType)
	if workType == "preset" || workType == "theme" {
		body = fmt.Sprintf(`{"type":%q,"app":"lumiverse"}`, workType)
	}
	request := httptest.NewRequest(http.MethodPost, "/v1/works", strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	response := apitest.Send(t, r, apitest.Authorized(request, session))
	if response.Code != http.StatusCreated {
		t.Fatalf("start a %s: status = %d, want 201: %s", workType, response.Code, response.Body.String())
	}
	var started apitest.StartedWork
	if err := json.Unmarshal(response.Body.Bytes(), &started); err != nil {
		t.Fatalf("decode the started %s: %v", workType, err)
	}
	return started
}

func TestCreatorCanAddReplaceAndClearABlurbForEveryWorkType(t *testing.T) {
	t.Parallel()
	for _, workType := range []string{"character", "lorebook", "preset", "theme", "pack"} {
		t.Run(workType, func(t *testing.T) {
			r, session := harness.NewVerifiedRouter(t)
			started := startDetailsWork(t, r, session, workType)

			for _, blurb := range []string{
				"A short pitch for a person.",
				"A replacement pitch with a clearer promise.",
				"",
			} {
				body, err := json.Marshal(map[string]any{
					"blurb": blurb, "isNsfw": false, "name": "Catalog name",
				})
				if err != nil {
					t.Fatal(err)
				}
				response := apitest.SaveDetails(t, r, session, started.ID, string(body))
				if response.Code != http.StatusNoContent {
					t.Fatalf("save blurb %q: status = %d, want 204: %s", blurb, response.Code, response.Body.String())
				}
				if saved := apitest.FetchStartedWork(t, r, session, started.ID); saved.Blurb != blurb {
					t.Fatalf("saved blurb = %q, want %q", saved.Blurb, blurb)
				}
			}
		})
	}
}

func TestCreatorEditsImportedTagsOnDraftAndPublishedWork(t *testing.T) {
	t.Parallel()
	r, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())
	metadata := apitest.ExampleMetadata("Tagged character")
	metadata["_keepDraft"] = true
	metadata["filename"] = "tagged.json"
	id := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, r, session, works, metadata, []byte(apitest.CardWithThirdPartyNamespaces)))

	save := func(tags string) {
		t.Helper()
		body := `{"name":"Tagged character","blurb":"","isNsfw":false,"tags":` + tags + `}`
		if response := apitest.SaveDetails(t, r, session, id, body); response.Code != http.StatusNoContent {
			t.Fatalf("save tags: %d %s", response.Code, response.Body.String())
		}
	}
	checkTags := func(path string, want ...string) {
		t.Helper()
		request := httptest.NewRequest(http.MethodGet, path, nil)
		if strings.Contains(path, "draftedChanges=true") {
			request = apitest.Authorized(request, session)
		}
		response := apitest.Send(t, r, request)
		if response.Code != http.StatusOK {
			t.Fatalf("read tags: %d %s", response.Code, response.Body.String())
		}
		var page apitest.WorkPageResponse
		if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
			t.Fatal(err)
		}
		if len(page.Tags) != len(want) {
			t.Fatalf("tags = %+v, want %v", page.Tags, want)
		}
		for i, tag := range page.Tags {
			if tag.Label != want[i] {
				t.Fatalf("tag %d = %q, want %q", i, tag.Label, want[i])
			}
		}
	}

	save(`["archivist","New tag"]`)
	checkTags("/v1/works/"+id+"?draftedChanges=true", "archivist", "New tag")
	if published := apitest.PublishWork(t, r, session, id); published.Code != http.StatusOK {
		t.Fatalf("publish: %d %s", published.Code, published.Body.String())
	}
	save(`["New tag"]`)
	checkTags("/v1/works/"+id+"?draftedChanges=true", "New tag")
	checkTags("/v1/works/"+id, "archivist", "New tag")
	if published := apitest.PublishWorkVersion(t, r, session, id, `{"summary":""}`); published.Code != http.StatusOK {
		t.Fatalf("publish the tags: %d %s", published.Code, published.Body.String())
	}
	checkTags("/v1/works/"+id, "New tag")
	for query, found := range map[string]bool{"New tag": true, "archivist": false} {
		response := apitest.Send(t, r, httptest.NewRequest(http.MethodGet,
			"/v1/works?q="+url.QueryEscape(`tag:"`+query+`"`), nil))
		if response.Code != http.StatusOK {
			t.Fatalf("search %q: %d %s", query, response.Code, response.Body.String())
		}
		var result struct {
			Items []struct {
				ID string `json:"id"`
			} `json:"items"`
		}
		if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		if (len(result.Items) == 1 && result.Items[0].ID == id) != found {
			t.Errorf("search %q returned %+v, expected work found %t", query, result.Items, found)
		}
	}
}

func TestTagEditsKeepTheUploadLimitsAndLeaveRejectedEditsUnsaved(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)
	started := apitest.StartCharacter(t, r, session)
	for _, tags := range [][]string{
		{strings.Repeat("界", 65)},
		{""},
		{"same", "same"},
		make([]string, 33),
	} {
		body, err := json.Marshal(map[string]any{
			"name": "Tagged", "blurb": "", "isNsfw": false, "tags": tags,
		})
		if err != nil {
			t.Fatal(err)
		}
		response := apitest.SaveDetails(t, r, session, started.ID, string(body))
		if response.Code != http.StatusBadRequest {
			t.Fatalf("tags %v: %d %s, want 400", tags, response.Code, response.Body.String())
		}
	}
	if saved := apitest.FetchStartedWork(t, r, session, started.ID); len(saved.Tags) != 0 {
		t.Fatalf("rejected tags changed the work: %+v", saved.Tags)
	}
	if response := apitest.SaveDetails(t, r, session, started.ID,
		`{"name":"Tagged","blurb":"","isNsfw":false,"tags":["  Moon  "]}`); response.Code != http.StatusNoContent {
		t.Fatalf("save trimmed tag: %d %s", response.Code, response.Body.String())
	}
	if saved := apitest.FetchStartedWork(t, r, session, started.ID); len(saved.Tags) != 1 || saved.Tags[0].Label != "Moon" {
		t.Fatalf("saved tags = %+v, want Moon", saved.Tags)
	}
}

func TestBlurbLimitCountsUnicodeCharactersAndNeverTruncates(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)
	started := apitest.StartCharacter(t, r, session)
	accepted := strings.Repeat("界", 400)
	tooLong := accepted + "界"

	detailsBody := func(blurb string) string {
		t.Helper()
		body, err := json.Marshal(map[string]any{
			"blurb": blurb, "isNsfw": false, "name": "Catalog name",
		})
		if err != nil {
			t.Fatal(err)
		}
		return string(body)
	}
	if response := apitest.SaveDetails(t, r, session, started.ID, detailsBody(accepted)); response.Code != http.StatusNoContent {
		t.Fatalf("save 400-character blurb: status = %d, want 204: %s", response.Code, response.Body.String())
	}

	response := apitest.SaveDetails(t, r, session, started.ID, detailsBody(tooLong))
	if response.Code != http.StatusBadRequest {
		t.Fatalf("save 401-character blurb: status = %d, want 400: %s", response.Code, response.Body.String())
	}
	var refusal struct {
		Error string `json:"error"`
		Field string `json:"field"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &refusal); err != nil {
		t.Fatal(err)
	}
	if refusal.Field != "blurb" || !strings.Contains(refusal.Error, "400") {
		t.Fatalf("refusal = %+v, want the blurb field and its limit", refusal)
	}
	if saved := apitest.FetchStartedWork(t, r, session, started.ID); saved.Blurb != accepted {
		t.Fatalf("saved blurb has %d characters, want the intact 400-character value", len([]rune(saved.Blurb)))
	}
}

func TestDetailsRequestMustSayWhetherToKeepOrClearTheBlurb(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)
	started := apitest.StartCharacter(t, r, session)
	if response := apitest.SaveDetails(t, r, session, started.ID,
		`{"name":"Catalog name","blurb":"Keep this pitch","isNsfw":false}`); response.Code != http.StatusNoContent {
		t.Fatalf("save the starting blurb: %d %s", response.Code, response.Body.String())
	}

	response := apitest.SaveDetails(t, r, session, started.ID,
		`{"name":"Renamed without the new field","isNsfw":false}`)
	if response.Code != http.StatusBadRequest {
		t.Fatalf("omit the blurb: status = %d, want 400: %s", response.Code, response.Body.String())
	}
	if saved := apitest.FetchStartedWork(t, r, session, started.ID); saved.Blurb != "Keep this pitch" {
		t.Fatalf("omitted blurb changed the saved value to %q", saved.Blurb)
	}
}

func TestATakenDownWorkRefusesNewDetailsWithTheFrozenCode(t *testing.T) {
	t.Parallel()
	_, r, session, _, pool := harness.NewVerifiedRoutersWithPool(t, 1<<20, api.DefaultDeadlines())
	workID := apitest.PublishedCharacter(t, r, session)
	if _, err := pool.Exec(context.Background(),
		`update users set role = 'admin', two_step_since = now() where username = 'verified.creator'`); err != nil {
		t.Fatalf("make the creator an admin: %v", err)
	}
	if takenDown := apitest.Send(t, r, apitest.AuthorizedJSONRequest(t, http.MethodPut,
		"/v1/works/"+workID+"/takedown", `{"reason":"Report under review"}`, session)); takenDown.Code != http.StatusNoContent {
		t.Fatalf("takedown status = %d, want 204: %s", takenDown.Code, takenDown.Body.String())
	}

	response := apitest.SaveDetails(t, r, session, workID,
		`{"name":"Renamed while taken down","blurb":"","isNsfw":false}`)
	if response.Code != http.StatusConflict {
		t.Fatalf("status = %d, want 409: %s", response.Code, response.Body.String())
	}
	var refusal page.CandidateConflict
	if err := json.Unmarshal(response.Body.Bytes(), &refusal); err != nil {
		t.Fatal(err)
	}
	if refusal.Code != page.CandidateConflictCodeWorkFrozen {
		t.Fatalf("code = %q, want %q", refusal.Code, page.CandidateConflictCodeWorkFrozen)
	}
}
