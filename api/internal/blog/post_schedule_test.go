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
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
)

type postSchedule struct {
	ID             string    `json:"id"`
	RevisionID     string    `json:"revisionId"`
	RevisionNumber int       `json:"revisionNumber"`
	At             time.Time `json:"at"`
	State          string    `json:"state"`
	StoppedBecause string    `json:"stoppedBecause"`
	CreatedBy      string    `json:"createdBy"`
	CreatedAt      time.Time `json:"createdAt"`
}

func (s blogStack) schedule(
	t *testing.T,
	session *http.Cookie,
	id string,
	version int,
	at time.Time,
) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(jsonRequest(t,
		http.MethodPost, "/v1/blog/posts/"+id+"/schedule",
		fmt.Sprintf(`{"version":%d,"at":%q}`, version, at.Format(time.RFC3339Nano)),
	), session))
}

func (s blogStack) scheduled(
	t *testing.T,
	session *http.Cookie,
	id string,
	version int,
	at time.Time,
) blogPost {
	t.Helper()
	response := s.schedule(t, session, id, version, at)
	if response.Code != http.StatusCreated {
		t.Fatalf("schedule status = %d, want 201: %s", response.Code, response.Body.String())
	}
	return decodePost(t, response)
}

func (s blogStack) cancelSchedule(
	t *testing.T,
	session *http.Cookie,
	id string,
) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(
		http.MethodDelete, "/v1/blog/posts/"+id+"/schedule", nil,
	), session))
}

func (s blogStack) runSchedules(t *testing.T, at time.Time) int {
	t.Helper()
	settled, err := s.handlers.Blog.PublishDueSchedules(t.Context(), at)
	if err != nil {
		t.Fatalf("run the scheduler: %v", err)
	}
	return settled
}

func (s blogStack) scheduledDraft(
	t *testing.T,
	session *http.Cookie,
	title, text string,
) (blogPost, time.Time) {
	t.Helper()
	draft := s.illarinDraft(t, session, title)
	written := s.saved(t, session, draft.ID, finished(draft, map[string]any{
		"body": json.RawMessage(paragraph(text)),
	}))
	due := time.Now().Add(time.Hour).Truncate(time.Second)
	return s.scheduled(t, session, written.ID, written.Version, due), due
}

func TestASchedulePublishesTheEditionItNamedAndNotALaterOne(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")

	waiting, due := stack.scheduledDraft(t, session, "Illarin ships on Tuesday", "The first words.")
	if waiting.Status != "draft" || waiting.Schedule == nil {
		t.Fatalf("scheduling left the post %q with schedule %+v", waiting.Status, waiting.Schedule)
	}
	if waiting.Schedule.State != "pending" || waiting.Schedule.RevisionNumber != 1 {
		t.Fatalf("schedule = %+v", waiting.Schedule)
	}
	if !waiting.Schedule.At.Equal(due.UTC()) {
		t.Errorf("schedule is due at %s, want %s", waiting.Schedule.At, due.UTC())
	}
	if stack.read(t, waiting.Slug).Code != http.StatusNotFound {
		t.Fatal("a scheduled post is already public")
	}
	if settled := stack.runSchedules(t, due.Add(-time.Minute)); settled != 0 {
		t.Fatalf("the worker published %d editions before they were due", settled)
	}

	edited := stack.saved(t, session, waiting.ID, finished(waiting, map[string]any{
		"version": waiting.Version,
		"body":    json.RawMessage(paragraph("Words written after the schedule was made.")),
	}))
	stack.checkpointed(t, session, edited.ID, edited.Version)

	if settled := stack.runSchedules(t, due.Add(time.Second)); settled != 1 {
		t.Fatalf("the worker settled %d editions, want 1", settled)
	}
	found := stack.reader(t, waiting.Slug)
	if !strings.Contains(firstWords(found.Body), "The first words.") {
		t.Fatalf("readers got %s, want the edition that was scheduled", found.Body.Content[0])
	}
	after := stack.working(t, session, waiting.ID)
	if after.Status != "published" || after.PublicRevision != waiting.Schedule.RevisionID {
		t.Fatalf("public revision = %q, want the scheduled one", after.PublicRevision)
	}
	if after.Schedule == nil || after.Schedule.State != "published" {
		t.Fatalf("schedule after publishing = %+v", after.Schedule)
	}
}

func TestCancellingAScheduleStopsItAndAskingTwiceIsHarmless(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")

	waiting, due := stack.scheduledDraft(t, session, "Not this week after all", "Held back.")

	response := stack.cancelSchedule(t, session, waiting.ID)
	if response.Code != http.StatusOK {
		t.Fatalf("cancel status = %d: %s", response.Code, response.Body.String())
	}
	cancelled := decodePost(t, response)
	if cancelled.Schedule == nil || cancelled.Schedule.State != "cancelled" {
		t.Fatalf("schedule after cancelling = %+v", cancelled.Schedule)
	}

	again := stack.cancelSchedule(t, session, waiting.ID)
	if again.Code != http.StatusOK {
		t.Fatalf("cancelling twice returned %d: %s", again.Code, again.Body.String())
	}

	if settled := stack.runSchedules(t, due.Add(time.Second)); settled != 0 {
		t.Fatalf("the worker published %d cancelled editions", settled)
	}
	if stack.read(t, waiting.Slug).Code != http.StatusNotFound {
		t.Error("a cancelled schedule still put the post in public view")
	}
	done, _ := stack.history(t, session, waiting.ID)
	if !hasAction(done, "post.schedule.cancelled") {
		t.Errorf("cancelling recorded no action: %+v", done)
	}
}

func TestAFormerWriterCannotPublishThroughAScheduleTheyLeftBehind(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	writer := stack.contributor(t, "writer@example.com", "writer.dev")
	announcement := stack.categoryBySlug(t, "announcement")

	draft := stack.started(t, writer.session, fmt.Sprintf(
		`{"categoryId":%q,"title":"Written as a writer"}`, announcement.ID,
	))
	written := stack.saved(t, writer.session, draft.ID, finished(draft, nil))
	due := time.Now().Add(time.Hour).Truncate(time.Second)
	waiting := stack.scheduled(t, writer.session, written.ID, written.Version, due)

	revoked := apitest.Send(t, stack.router, apitest.Authorized(httptest.NewRequest(
		http.MethodDelete, "/v1/blog/writers/"+writer.writer.AccountID, nil,
	), stack.admin))
	if revoked.Code != http.StatusNoContent {
		t.Fatalf("revoke status = %d: %s", revoked.Code, revoked.Body.String())
	}

	if settled := stack.runSchedules(t, due.Add(time.Second)); settled != 0 {
		t.Fatalf("a former writer published %d editions", settled)
	}
	if stack.read(t, waiting.Slug).Code != http.StatusNotFound {
		t.Fatal("a former writer put their post in public view")
	}
	if state := scheduleState(t, stack, waiting.Schedule.ID); state != "stopped" {
		t.Errorf("schedule of a former writer is %q, want stopped", state)
	}
}

func TestAnInterruptedWorkerLeavesTheEditionRecoverableAndNotHalfPublic(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")

	waiting, due := stack.scheduledDraft(t, session, "Survives a restart", "The words that go live.")

	_, err := stack.pool.Exec(t.Context(), `
		update post_schedules
		   set state = 'publishing', attempts = 1,
		       lease_token = gen_random_uuid(), lease_expires_at = $2
		 where id = $1
	`, waiting.Schedule.ID, due.Add(time.Second))
	if err != nil {
		t.Fatalf("leave a lease behind: %v", err)
	}
	if stack.read(t, waiting.Slug).Code != http.StatusNotFound {
		t.Fatal("an interrupted attempt left the post partly public")
	}

	if settled := stack.runSchedules(t, due.Add(time.Minute)); settled != 1 {
		t.Fatalf("the worker recovered %d abandoned editions, want 1", settled)
	}
	found := stack.reader(t, waiting.Slug)
	if !strings.Contains(firstWords(found.Body), "go live") {
		t.Fatalf("the recovered edition reads %s", found.Body.Content[0])
	}
}

func TestAScheduledEditionKeepsItsPicturesAfterTheDraftedChangesDropsThem(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.siteAdmin(t, "editor@example.com", "illarin.editor")

	draft := stack.illarinDraft(t, session, "An article with a picture")
	picture := stack.uploaded(t, session, draft.ID, "body", apitest.PNG(t, 800, 400))
	written := stack.saved(t, session, draft.ID, finished(draft, map[string]any{
		"body": bodyWithPicture(picture.ID, "The workspace"),
	}))
	due := time.Now().Add(time.Hour).Truncate(time.Second)
	waiting := stack.scheduled(t, session, written.ID, written.Version, due)

	stack.saved(t, session, waiting.ID, finished(waiting, map[string]any{
		"version": waiting.Version,
		"body":    json.RawMessage(paragraph("No picture any more.")),
	}))

	var held int
	err := stack.pool.QueryRow(t.Context(), `
		select count(*) from post_media_uses where media_id = $1 and revision_id = $2
	`, picture.ID, waiting.Schedule.RevisionID).Scan(&held)
	if err != nil {
		t.Fatalf("count what the scheduled edition refers to: %v", err)
	}
	if held != 1 {
		t.Fatalf("the scheduled edition refers to %d pictures, want 1", held)
	}
	if _, err := cleanup(stack.handlers.Works).Cleanup(t.Context()); err != nil {
		t.Fatalf("cleanup: %v", err)
	}
	var blob *string
	err = stack.pool.QueryRow(t.Context(),
		`select blob_id::text from post_media where id = $1`, picture.ID).Scan(&blob)
	if err != nil {
		t.Fatalf("read the picture after cleanup: %v", err)
	}
	if blob == nil {
		t.Fatal("cleanup took the picture a scheduled edition still needs")
	}
}

func hasAction(done []postAction, named string) bool {
	return actionOf(done, named) != nil
}

func actionOf(done []postAction, named string) *postAction {
	for index := range done {
		if done[index].Action == named {
			return &done[index]
		}
	}
	return nil
}

func scheduleState(t *testing.T, stack blogStack, id string) string {
	t.Helper()
	var state string
	err := stack.pool.QueryRow(t.Context(),
		`select state from post_schedules where id = $1`, id).Scan(&state)
	if err != nil {
		t.Fatalf("read the schedule state: %v", err)
	}
	return state
}

func firstWords(document postBody) string {
	if len(document.Content) == 0 {
		return ""
	}
	written, err := json.Marshal(document.Content[0])
	if err != nil {
		return ""
	}
	return string(written)
}

// cleanup cleans up blobs the way the server's background cleanup does
func cleanup(works *work.Service) *storage.Cleanup {
	return storage.NewCleanup(works.Pool(), works.Store())
}
