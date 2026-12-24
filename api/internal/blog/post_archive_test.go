package blog_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

type postSummary struct {
	ID           string       `json:"id"`
	Slug         string       `json:"slug"`
	OriginalSlug string       `json:"originalSlug"`
	Title        string       `json:"title"`
	Summary      string       `json:"summary"`
	Category     blogCategory `json:"category"`
	Byline       postByline   `json:"byline"`
	PublishedAt  time.Time    `json:"publishedAt"`
	UpdatedAt    *time.Time   `json:"updatedAt"`
}

type postArchive struct {
	Posts    []postSummary `json:"posts"`
	Page     int           `json:"page"`
	Pages    int           `json:"pages"`
	Total    int           `json:"total"`
	Category *blogCategory `json:"category"`
}

func (s blogStack) browse(t *testing.T, query string) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, httptest.NewRequest(http.MethodGet, "/v1/posts"+query, nil))
}

func (s blogStack) archive(t *testing.T, query string) postArchive {
	t.Helper()
	response := s.browse(t, query)
	if response.Code != http.StatusOK {
		t.Fatalf("read the archive %q status = %d: %s", query, response.Code, response.Body.String())
	}
	var found postArchive
	if err := json.Unmarshal(response.Body.Bytes(), &found); err != nil {
		t.Fatalf("decode the archive: %v", err)
	}
	return found
}

func (s blogStack) dated(t *testing.T, id string, at time.Time) {
	t.Helper()
	_, err := s.pool.Exec(context.Background(), `
		update posts set published_at = $2 where id = $1
	`, id, at)
	if err != nil {
		t.Fatalf("date the post: %v", err)
	}
}

func (s blogStack) publishedOn(
	t *testing.T,
	session *http.Cookie,
	title string,
	at time.Time,
) blogPost {
	t.Helper()
	draft := s.illarinDraft(t, session, title)
	written := s.saved(t, session, draft.ID, finished(draft, nil))
	live := s.publishedAt(t, session, written.ID, written.Version)
	s.dated(t, live.ID, at)
	return live
}

func titlesOf(found postArchive) []string {
	titles := make([]string, 0, len(found.Posts))
	for _, one := range found.Posts {
		titles = append(titles, one.Title)
	}
	return titles
}

func TestTheArchiveHoldsOnlyPostsAReaderCanAlreadyOpen(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")

	live := stack.publishedOn(t, session, "The one public post",
		time.Date(2026, time.May, 1, 9, 0, 0, 0, time.UTC))
	stack.illarinDraft(t, session, "A draft nobody has seen")
	stack.scheduledDraft(t, session, "An edition held for later", "It goes live next hour.")

	found := stack.archive(t, "")
	if len(found.Posts) != 1 || found.Posts[0].Slug != live.Slug {
		t.Fatalf("the archive holds %v", titlesOf(found))
	}

	stack.saved(t, session, live.ID, finished(live, map[string]any{
		"version": stack.working(t, session, live.ID).Version,
		"title":   "A title only the drafted changes carry",
	}))
	after := stack.archive(t, "")
	if after.Posts[0].Title != "The one public post" {
		t.Errorf("the archive shows the drafted changes title %q", after.Posts[0].Title)
	}
}
