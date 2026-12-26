package page_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
)

func TestWorkPageAnswersNormallyForAnUnlistedWork(t *testing.T) {
	t.Parallel()
	r, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())
	metadata := apitest.ExampleMetadata("Kept Back")
	metadata["filename"] = "kept-back.lumitheme"
	metadata["visibility"] = "unlisted"
	workID := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, r, session, works, metadata, []byte("theme")))

	page := apitest.FetchWorkPage(t, r, "/v1/works/"+workID)

	if page.Visibility != "unlisted" {
		t.Fatalf("visibility = %q, want unlisted", page.Visibility)
	}
}

func TestTakenDownDeletedAndNeverExistedWorksAnswerAlike(t *testing.T) {
	t.Parallel()
	r, session, works, pool := harness.NewVerifiedUploadRouterWithPool(t, format.NewRegistry())
	takeDown := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(
		t, r, session, works, withFilename(apitest.ExampleMetadata("TakenDown"), "taken down"), []byte("a"),
	))
	deleted := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(
		t, r, session, works, withFilename(apitest.ExampleMetadata("Deleted"), "deleted"), []byte("b"),
	))
	staff := "11111111-1111-1111-1111-111111111111"
	if _, err := pool.Exec(context.Background(), `
		insert into users (id, username) values ($1, 'staff')
	`, staff); err != nil {
		t.Fatalf("seed staff account: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `
		update works
		   set taken_down_at = now(), taken_down_by = $2, taken_down_reason = 'testing'
		 where id = $1
	`, takeDown, staff); err != nil {
		t.Fatalf("take down work: %v", err)
	}
	if _, err := pool.Exec(context.Background(),
		`update works set deleted_at = now(), recoverable_until = now() + interval '30 days' where id = $1`, deleted,
	); err != nil {
		t.Fatalf("delete work: %v", err)
	}

	never := "22222222-2222-2222-2222-222222222222"
	var bodies []string
	for _, id := range []string{takeDown, deleted, never} {
		response := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/v1/works/"+id, nil))
		if response.Code != http.StatusNotFound {
			t.Fatalf("GET /v1/works/%s status = %d, want 404: %s",
				id, response.Code, response.Body.String())
		}
		bodies = append(bodies, response.Body.String())
	}
	if bodies[0] != bodies[1] || bodies[1] != bodies[2] {
		t.Fatalf("the three refusals differ: %q", bodies)
	}
}

func TestBlurredReaderIsNeverHandedAClearImageSize(t *testing.T) {
	t.Parallel()
	r, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())
	metadata := apitest.ExampleMetadata("After Dark")
	metadata["_keepDraft"] = true
	metadata["filename"] = "after-dark.lumitheme"
	metadata["isNsfw"] = true
	workID := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, r, session, works, metadata, []byte("theme")))
	added := apitest.Send(t, r, apitest.Authorized(apitest.MediaUploadRequest(
		t, workID, "avatar", apitest.PNG(t, 600, 600),
	), session))
	if added.Code != http.StatusCreated {
		t.Fatalf("add media status = %d, want 201: %s", added.Code, added.Body.String())
	}

	if got := apitest.PublishWork(t, r, session, workID); got.Code != http.StatusOK {
		t.Fatalf("publish media: %d %s", got.Code, got.Body.String())
	}

	for _, preference := range []string{"blurred", "hidden"} {
		page := apitest.FetchWorkPage(t, r, "/v1/works/"+workID+"?nsfw="+preference)
		if len(page.Media) != 1 {
			t.Fatalf("%s media = %+v", preference, page.Media)
		}
		encoded, err := json.Marshal(page)
		if err != nil {
			t.Fatalf("re-encode work page: %v", err)
		}
		for _, clear := range []string{"/detail/", "/thumb/", "/og/"} {
			if strings.Contains(string(encoded), clear) {
				t.Errorf("a %s reader was handed a %s size: %s", preference, clear, encoded)
			}
		}
		if page.Preview == nil || !strings.Contains(*page.Preview, "/og_blurred/") {
			t.Errorf("%s preview = %v, want the blurred social preview", preference, page.Preview)
		}
	}

	shown := apitest.FetchWorkPage(t, r, "/v1/works/"+workID+"?nsfw=shown")
	if !strings.HasSuffix(shown.Media[0].DetailURL, "/detail/3") {
		t.Errorf("a shown reader got %q", shown.Media[0].DetailURL)
	}
	if shown.Preview == nil || !strings.Contains(*shown.Preview, "/og_blurred/") {
		t.Errorf("preview = %v; a link preview has no reader to ask, so it stays blurred", shown.Preview)
	}
}

func withFilename(metadata map[string]any, name string) map[string]any {
	metadata["filename"] = name + ".lumitheme"
	return metadata
}
