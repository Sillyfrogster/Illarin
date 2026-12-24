package upload_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestADraftResolvesForItsOwnerAndReturnsTheUniform404ForEveryoneElse(t *testing.T) {
	t.Parallel()
	setup, r, session, _ := harness.NewVerifiedRoutersWithService(t, 1<<20, api.DefaultDeadlines())
	started := apitest.StartCharacter(t, r, session)

	owner := apitest.Send(t, r, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/works/"+started.ID, nil), session))
	if owner.Code != http.StatusOK {
		t.Fatalf("the owner got %d for their own draft", owner.Code)
	}

	stranger := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/v1/works/"+started.ID, nil))
	if stranger.Code != http.StatusNotFound {
		t.Errorf("a signed-out reader got %d for a draft, want 404", stranger.Code)
	}

	other := apitest.SignUp(t, setup, "other@example.com", "other.creator")
	signedIn := apitest.Send(t, r, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/works/"+started.ID, nil), other))
	if signedIn.Code != http.StatusNotFound {
		t.Errorf("another account got %d for someone else's draft, want 404", signedIn.Code)
	}
}

func TestADraftIsInNoBrowseOrSearchResult(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)
	started := apitest.StartCharacter(t, r, session)

	for _, path := range []string{
		"/v1/works",
		"/v1/works?kind=character",
		"/v1/works?q=character",
	} {
		listing := apitest.Send(t, r, apitest.Authorized(httptest.NewRequest(http.MethodGet, path, nil), session))
		if listing.Code != http.StatusOK {
			t.Fatalf("GET %s status = %d, want 200: %s", path, listing.Code, listing.Body.String())
		}
		if strings.Contains(listing.Body.String(), started.ID) {
			t.Errorf("a draft appeared in %s", path)
		}
	}
}
