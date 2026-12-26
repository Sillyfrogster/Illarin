package page_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
)

func TestBlurredReaderGetsNoClearImage(t *testing.T) {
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
