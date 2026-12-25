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

func (s blogStack) hearsOfPosts(t *testing.T, session *http.Cookie) []string {
	t.Helper()
	if _, err := s.handlers.Notifications.FanOut(t.Context(), time.Now().Add(time.Hour)); err != nil {
		t.Fatalf("deliver the bell messages: %v", err)
	}
	response := apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/notifications", nil), session,
	))
	var page struct {
		Items []struct {
			Type string `json:"type"`
			Post struct {
				Title string `json:"title"`
			} `json:"post"`
		} `json:"items"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
		t.Fatalf("decode the bell: %v", err)
	}
	titles := []string{}
	for _, item := range page.Items {
		if item.Type == "post_published" {
			titles = append(titles, item.Post.Title)
		}
	}
	return titles
}

func TestAPostReachesTheBellOnlyWhenItsWriterChoosesAndOnlyThoseWhoWantIt(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	author := stack.siteAdmin(t, "editor@example.com", "illarin.editor")
	reader := stack.member(t, "reader@example.com", "night.reader")
	stopped := stack.member(t, "quiet@example.com", "quiet.reader")
	stop := apitest.Authorized(
		httptest.NewRequest(http.MethodPut, "/v1/notifications/stopped/post_published", nil), stopped,
	)
	if got := apitest.Send(t, stack.router, stop); got.Code != http.StatusNoContent {
		t.Fatalf("turning blog posts off = %d: %s", got.Code, got.Body.String())
	}
	publish := func(title string, tell bool) blogPost {
		t.Helper()
		draft := stack.illarinDraft(t, author, title)
		ready := stack.saved(t, author, draft.ID, finished(draft, nil))
		response := apitest.Send(t, stack.router, apitest.Authorized(jsonRequest(t,
			http.MethodPost, "/v1/blog/posts/"+draft.ID+"/publish",
			fmt.Sprintf(`{"version":%d,"tellEveryone":%t}`, ready.Version, tell),
		), author))
		if response.Code != http.StatusOK {
			t.Fatalf("publish = %d: %s", response.Code, response.Body.String())
		}
		return decodePost(t, response)
	}

	publish("A quiet post", false)
	told := publish("A post for everyone", true)

	if got := stack.hearsOfPosts(t, reader); len(got) != 1 || got[0] != "A post for everyone" {
		t.Fatalf("a reader hears of %v, want only the post meant for everyone", got)
	}
	if got := stack.hearsOfPosts(t, stopped); len(got) != 0 {
		t.Errorf("someone who turned blog posts off hears of %v", got)
	}
	if got := stack.hearsOfPosts(t, author); len(got) != 0 {
		t.Errorf("the writer hears of their own post: %v", got)
	}
	stack.unpublished(t, author, told.ID, told.Version, "", "")
	if got := stack.hearsOfPosts(t, reader); len(got) != 0 {
		t.Errorf("an unpublished post stays in the bell: %v", got)
	}
}

func TestADraftIsSavedWithoutATitleButNotPublished(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	author := stack.siteAdmin(t, "editor@example.com", "illarin.editor")
	draft := stack.illarinDraft(t, author, "")
	saved := stack.saved(t, author, draft.ID, finished(draft, nil))
	if refused := stack.publishAt(t, author, draft.ID, saved.Version); refused.Code != http.StatusBadRequest {
		t.Fatalf("publishing without a title = %d: %s", refused.Code, refused.Body.String())
	}
	titled := stack.saved(t, author, draft.ID, finished(saved, map[string]any{"title": "Now it's named"}))
	if titled.Slug != "now-its-named" {
		t.Errorf("address = %q, want it taken from the title", titled.Slug)
	}
}
