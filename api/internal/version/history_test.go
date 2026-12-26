package version_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func readUpdateHistory(
	t *testing.T,
	r http.Handler,
	workID string,
	session *http.Cookie,
) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/v1/works/"+workID+"/versions", nil)
	if session != nil {
		request = apitest.Authorized(request, session)
	}
	return apitest.Send(t, r, request)
}

func TestVersionHistoryFollowsTheWorksCurrentAccess(t *testing.T) {
	t.Parallel()
	_, r, session, _, pool := harness.NewVerifiedRoutersWithPool(t, 1<<20, api.DefaultDeadlines())
	started := apitest.StartCharacter(t, r, session)
	apitest.WriteCharacterFloor(t, r, session, started)
	if got := apitest.PublishWork(t, r, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish status = %d, want 200: %s", got.Code, got.Body.String())
	}
	unlisted := apitest.Send(t, r, apitest.AuthorizedJSONRequest(t, http.MethodPut,
		"/v1/works/"+started.ID+"/visibility", `{"visibility":"unlisted"}`, session))
	if unlisted.Code != http.StatusNoContent {
		t.Fatalf("unlist status = %d, want 204: %s", unlisted.Code, unlisted.Body.String())
	}
	open := readUpdateHistory(t, r, started.ID, nil)
	if open.Code != http.StatusOK {
		t.Fatalf("an unlisted work's history status = %d, want 200: %s", open.Code, open.Body.String())
	}
	if strings.Contains(open.Body.String(), "downloads") {
		t.Fatalf("a reader was told how often each version was downloaded: %s", open.Body.String())
	}

	staff := "11111111-1111-1111-1111-111111111111"
	if _, err := pool.Exec(context.Background(),
		`insert into users (id, username) values ($1, 'staff')`, staff); err != nil {
		t.Fatalf("seed staff account: %v", err)
	}
	if _, err := pool.Exec(context.Background(), `
		update works set taken_down_at = now(), taken_down_by = $2, taken_down_reason = 'testing'
		 where id = $1
	`, started.ID, staff); err != nil {
		t.Fatalf("take down work: %v", err)
	}

	if stranger := readUpdateHistory(t, r, started.ID, nil); stranger.Code != http.StatusNotFound {
		t.Fatalf("a taken down work's history status = %d, want 404: %s",
			stranger.Code, stranger.Body.String())
	}
	if owner := readUpdateHistory(t, r, started.ID, session); owner.Code != http.StatusOK {
		t.Fatalf("the owner's taken down history status = %d, want 200: %s",
			owner.Code, owner.Body.String())
	} else if !strings.Contains(owner.Body.String(), `"downloads":0`) {
		t.Fatalf("the owner's history has no download counts: %s", owner.Body.String())
	}
}
