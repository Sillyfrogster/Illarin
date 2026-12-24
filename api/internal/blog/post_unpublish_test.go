package blog_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

type tombstone struct {
	Slug        string `json:"slug"`
	Explanation string `json:"explanation"`
}

type postUnpublishing struct {
	Reason      string    `json:"reason"`
	Explanation string    `json:"explanation"`
	By          string    `json:"by"`
	At          time.Time `json:"at"`
}

func (s blogStack) unpublish(
	t *testing.T,
	session *http.Cookie,
	id, body string,
) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(jsonRequest(t,
		http.MethodPost, "/v1/blog/posts/"+id+"/unpublish", body,
	), session))
}

func (s blogStack) unpublished(
	t *testing.T,
	session *http.Cookie,
	id string,
	version int,
	reason, explanation string,
) blogPost {
	t.Helper()
	body := fmt.Sprintf(`{"version":%d,"reason":%q,"explanation":%q}`,
		version, reason, explanation)
	response := s.unpublish(t, session, id, body)
	if response.Code != http.StatusOK {
		t.Fatalf("unpublish status = %d: %s", response.Code, response.Body.String())
	}
	return decodePost(t, response)
}

func (s blogStack) gone(t *testing.T, slug string) (tombstone, string) {
	t.Helper()
	response := s.read(t, slug)
	if response.Code != http.StatusGone {
		t.Fatalf("read %s status = %d, want 410: %s", slug, response.Code, response.Body.String())
	}
	var found tombstone
	if err := json.Unmarshal(response.Body.Bytes(), &found); err != nil {
		t.Fatalf("decode tombstone: %v", err)
	}
	return found, response.Body.String()
}

func TestWithdrawingAPostLeavesATombstoneAndKeepsEverythingElse(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")
	live := stack.livePost(t, session, "A post we took down")

	gone := stack.unpublished(t, session, live.ID, live.Version,
		"Legal asked for it while they check a claim.",
		"We are checking a claim in this article and will put it back.")

	if gone.Status != "unpublished" {
		t.Fatalf("withdrawing left the post %q", gone.Status)
	}
	if gone.Slug != live.Slug {
		t.Errorf("withdrawing moved the post to %q", gone.Slug)
	}
	if gone.PublishedAt == nil || !gone.PublishedAt.Equal(*live.PublishedAt) {
		t.Errorf("original publication date = %v, want %v", gone.PublishedAt, live.PublishedAt)
	}
	if gone.UpdatedPublicAt != nil {
		t.Errorf("unpublishing set the public updated date to %v", gone.UpdatedPublicAt)
	}
	if gone.Byline == nil || gone.Byline.Handle != "illarin.editor" {
		t.Errorf("unpublishing changed the byline to %+v", gone.Byline)
	}
	if gone.PublicRevision != live.PublicRevision {
		t.Errorf("unpublishing changed the kept public edition to %q", gone.PublicRevision)
	}
	if len(gone.Body.Content) == 0 {
		t.Error("unpublishing emptied the drafted changes")
	}
	if len(stack.revisions(t, session, live.ID)) == 0 {
		t.Error("unpublishing removed the editions the post had kept")
	}

	found, body := stack.gone(t, live.Slug)
	if found.Slug != live.Slug {
		t.Errorf("tombstone address = %q, want %q", found.Slug, live.Slug)
	}
	if found.Explanation != "We are checking a claim in this article and will put it back." {
		t.Errorf("tombstone explanation = %q", found.Explanation)
	}
	for _, leaked := range []string{
		live.Title, "Illarin now keeps its own writing.", "illarin.editor",
		"Legal asked for it while they check a claim.", live.PublicRevision,
	} {
		if strings.Contains(body, leaked) {
			t.Errorf("the tombstone leaks %q: %s", leaked, body)
		}
	}
}

func TestAWithdrawnPostLeavesEveryPlaceAReaderCouldFindIt(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")

	staying := stack.livePost(t, session, "The post that stays")
	going := stack.livePost(t, session, "The post that goes")

	stack.unpublished(t, session, going.ID, going.Version, "It named the wrong version.", "")

	whole := stack.archive(t, "")
	if whole.Total != 1 || len(whole.Posts) != 1 || whole.Posts[0].ID != staying.ID {
		t.Fatalf("the archive still lists the unpublished post: %+v", whole)
	}
	narrowed := stack.archive(t, "?category="+staying.Category.Slug)
	if narrowed.Total != 1 {
		t.Errorf("the category archive holds %d posts, want 1", narrowed.Total)
	}
	for _, further := range stack.reader(t, staying.Slug).Related {
		if further.ID == going.ID {
			t.Error("further reading offers a unpublished post")
		}
	}
}

func TestWithdrawalKeepsThePrivateReasonApartFromWhatReadersSee(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")
	live := stack.livePost(t, session, "A post with a private reason")

	silent := stack.unpublish(t, session, live.ID,
		fmt.Sprintf(`{"version":%d,"reason":""}`, live.Version))
	if silent.Code != http.StatusBadRequest {
		t.Fatalf("a unpublishing without a reason returned %d: %s",
			silent.Code, silent.Body.String())
	}
	same := stack.unpublish(t, session, live.ID, fmt.Sprintf(
		`{"version":%d,"reason":"A claim we are checking.","explanation":"A claim we are checking."}`,
		live.Version,
	))
	if same.Code != http.StatusBadRequest {
		t.Fatalf("reusing the private reason as the public one returned %d: %s",
			same.Code, same.Body.String())
	}

	quiet := stack.unpublished(t, session, live.ID, live.Version, "A claim we are checking.", "")
	if quiet.Unpublishing == nil || quiet.Unpublishing.Reason != "A claim we are checking." {
		t.Fatalf("the editor cannot see why the post came down: %+v", quiet.Unpublishing)
	}
	if quiet.Unpublishing.Explanation != "" || quiet.Unpublishing.By != "illarin.editor" {
		t.Errorf("unpublishing = %+v", quiet.Unpublishing)
	}
	found, body := stack.gone(t, live.Slug)
	if found.Explanation != "" {
		t.Errorf("a unpublishing with no public explanation shows %q", found.Explanation)
	}
	if strings.Contains(body, "A claim we are checking.") {
		t.Errorf("the tombstone shows the private reason: %s", body)
	}
}

func TestOnlyThePostsOwnPeopleWithdrawItAndOnlyAtTheVersionTheyHold(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	writer := stack.contributor(t, "dev@example.com", "illarin.dev")
	stranger := stack.contributor(t, "other@example.com", "other.dev")
	admin := stack.siteAdmin(t, "boss@example.com", "illarin.boss")

	draft := stack.started(t, writer.session, fmt.Sprintf(
		`{"categoryId":%q,"title":"A contributor's post"}`, stack.categoryBySlug(t, "announcement").ID,
	))
	stack.saved(t, writer.session, draft.ID, finished(draft, nil))
	live := stack.published(t, writer.session, draft.ID)

	refused := stack.unpublish(t, stranger.session, live.ID, fmt.Sprintf(
		`{"version":%d,"reason":"I do not like it."}`, live.Version,
	))
	if refused.Code != http.StatusForbidden && refused.Code != http.StatusNotFound {
		t.Fatalf("a stranger withdrew the post: %d %s", refused.Code, refused.Body.String())
	}
	stale := stack.unpublish(t, writer.session, live.ID, fmt.Sprintf(
		`{"version":%d,"reason":"It was wrong."}`, live.Version-1,
	))
	if stale.Code != http.StatusConflict {
		t.Fatalf("a stale unpublishing returned %d: %s", stale.Code, stale.Body.String())
	}
	if stack.read(t, live.Slug).Code != http.StatusOK {
		t.Error("a refused unpublishing took the post down anyway")
	}

	byAdmin := stack.unpublished(t, admin, live.ID, live.Version, "It named an unreleased build.", "")
	if byAdmin.Status != "unpublished" {
		t.Errorf("an admin could not unpublish the post: %q", byAdmin.Status)
	}
}

func TestWithdrawalStopsAnEditionThatWasWaitingToGoLive(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")
	live := stack.livePost(t, session, "A post with an update on the way")
	later := time.Now().Add(2 * time.Hour).UTC().Format(time.RFC3339)
	waiting := apitest.Send(t, stack.router, apitest.Authorized(jsonRequest(t,
		http.MethodPost, "/v1/blog/posts/"+live.ID+"/schedule",
		fmt.Sprintf(`{"version":%d,"at":%q}`, live.Version, later),
	), session))
	if waiting.Code != http.StatusCreated {
		t.Fatalf("schedule status = %d: %s", waiting.Code, waiting.Body.String())
	}
	held := decodePost(t, waiting)

	gone := stack.unpublished(t, session, held.ID, held.Version, "Hold everything.", "")

	if gone.Schedule == nil || gone.Schedule.State != "cancelled" {
		t.Fatalf("the waiting edition is %+v, want a cancelled schedule", gone.Schedule)
	}
}
