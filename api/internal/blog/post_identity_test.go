package blog_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func (s blogStack) correctAddress(
	t *testing.T,
	session *http.Cookie,
	id, slug string,
) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(jsonRequest(t,
		http.MethodPut, "/v1/blog/posts/"+id+"/address",
		fmt.Sprintf(`{"slug":%q}`, slug),
	), session))
}

func (s blogStack) addressCorrected(
	t *testing.T,
	session *http.Cookie,
	id, slug string,
) blogPost {
	t.Helper()
	response := s.correctAddress(t, session, id, slug)
	if response.Code != http.StatusOK {
		t.Fatalf("correct address status = %d: %s", response.Code, response.Body.String())
	}
	return decodePost(t, response)
}

func (s blogStack) livePost(t *testing.T, session *http.Cookie, title string) blogPost {
	t.Helper()
	draft := s.illarinDraft(t, session, title)
	s.saved(t, session, draft.ID, finished(draft, nil))
	return s.published(t, session, draft.ID)
}

func TestOnlyAnAdminCorrectsAnAddressAndOnlyOnceItIsPublished(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	writer := stack.contributor(t, "writer@example.com", "writer.dev")
	announcement := stack.categoryBySlug(t, "announcement")
	draft := stack.started(t, writer.session, fmt.Sprintf(
		`{"categoryId":%q,"title":"Not yours to move"}`, announcement.ID,
	))
	stack.saved(t, writer.session, draft.ID, finished(draft, nil))

	admin := stack.siteAdmin(t, "the.admin@example.com", "the.admin")
	if code := stack.correctAddress(t, admin, draft.ID, "too-early").Code; code != http.StatusBadRequest {
		t.Errorf("an unpublished post was corrected: %d", code)
	}

	stack.published(t, writer.session, draft.ID)
	if code := stack.correctAddress(t, writer.session, draft.ID, "mine-now").Code; code != http.StatusForbidden {
		t.Errorf("a contributor corrected an address: %d", code)
	}
	if code := stack.correctAddress(t, admin, draft.ID, "category").Code; code != http.StatusBadRequest {
		t.Errorf("a correction took a reserved address: %d", code)
	}
	stack.addressCorrected(t, admin, draft.ID, "moved-by-the-admin")

	var actions int
	err := stack.pool.QueryRow(context.Background(), `
		select count(*) from blog_activity_log
		 where post_id = $1 and action = 'post.address.corrected'
	`, draft.ID).Scan(&actions)
	if err != nil {
		t.Fatalf("read the correction audit: %v", err)
	}
	if actions != 1 {
		t.Errorf("the correction left %d audit rows", actions)
	}
}
