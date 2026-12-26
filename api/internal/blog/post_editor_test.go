package blog_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func (s blogStack) sent(
	t *testing.T,
	who contributor,
	request *http.Request,
) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(request, who.session))
}

func (s blogStack) startedBy(t *testing.T, who contributor, body string) blogPost {
	t.Helper()
	return s.started(t, who.session, body)
}

func (s blogStack) postsOf(t *testing.T, who contributor) []blogPost {
	t.Helper()
	response := s.sent(t, who, httptest.NewRequest(
		http.MethodGet, "/v1/blog/posts", nil,
	))
	if response.Code != http.StatusOK {
		t.Fatalf("list posts status = %d: %s", response.Code, response.Body.String())
	}
	var listed postList
	if err := json.Unmarshal(response.Body.Bytes(), &listed); err != nil {
		t.Fatalf("decode posts: %v", err)
	}
	return listed.Posts
}

func TestSavingNeverPublishes(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	writer := stack.contributor(t, "writer@example.com", "publication.writer")
	announcement := stack.categoryBySlug(t, "announcement")

	draft := stack.startedBy(t, writer, fmt.Sprintf(
		`{"categoryId":%q,"title":"Quiet by default"}`, announcement.ID,
	))
	working := finished(draft, map[string]any{
		"status":         "published",
		"publishedAt":    time.Now(),
		"publish":        true,
		"publicRevision": draft.ID,
	})
	body, err := json.Marshal(working)
	if err != nil {
		t.Fatalf("encode the drafted changes: %v", err)
	}
	saved := stack.sent(t, writer, jsonRequest(t,
		http.MethodPut, "/v1/blog/posts/"+draft.ID, string(body),
	))
	if saved.Code != http.StatusBadRequest && saved.Code != http.StatusOK {
		t.Fatalf("save status = %d: %s", saved.Code, saved.Body.String())
	}

	after := stack.sent(t, writer, httptest.NewRequest(
		http.MethodGet, "/v1/blog/posts/"+draft.ID, nil,
	))
	held := decodePost(t, after)
	if held.Status != "draft" || held.PublishedAt != nil {
		t.Fatalf("a save published the post: %+v", held)
	}
	if reading := stack.read(t, draft.Slug); reading.Code != http.StatusNotFound {
		t.Fatalf("a saved draft answered readers with %d", reading.Code)
	}
}
