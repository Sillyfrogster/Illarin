package notify_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

func TestTakingDownAWorkTellsItsOwnerWhyOnceTheFanOutRuns(t *testing.T) {
	t.Parallel()
	s := newInboxStack(t)
	workID := s.upload(t, "Moonlit Archive")
	s.takeDown(t, workID, "Copyright report under review")

	if waiting := s.inbox(t, s.creator, ""); len(waiting.Items) != 0 {
		t.Fatalf("recording put %d entries in the inbox before the fan-out ran", len(waiting.Items))
	}
	s.fanOut(t, time.Now())

	response := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/notifications", nil), s.creator))
	if response.Code != http.StatusOK {
		t.Fatalf("inbox status = %d, want 200: %s", response.Code, response.Body.String())
	}
	if strings.Contains(response.Body.String(), staffHandle) {
		t.Fatalf("the owner's inbox names the staff member: %s", response.Body.String())
	}
	var page inboxPage
	if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
		t.Fatalf("decode inbox: %v", err)
	}
	if len(page.Items) != 1 {
		t.Fatalf("inbox has %d entries, want 1: %s", len(page.Items), response.Body.String())
	}
	entry := page.Items[0]
	if entry.Type != "work_taken_down" || entry.Work == nil || entry.Work.ID != workID ||
		entry.Work.Name != "Moonlit Archive" || entry.Reason != "Copyright report under review" ||
		entry.ReadAt != nil || entry.CreatedAt.IsZero() {
		t.Fatalf("taken down entry = %+v", entry)
	}
	if staffInbox := s.inbox(t, s.staff, ""); len(staffInbox.Items) != 0 {
		t.Fatalf("the staff member who acted has %d entries, want none", len(staffInbox.Items))
	}
	if emailed := s.outbox.Notices; len(emailed) != 1 || emailed[0] != "creator@example.com: Illarin staff took down Moonlit Archive" {
		t.Fatalf("emails after a takedown = %q, want one that names the work", emailed)
	}
}

func TestNothingTheOwnerReadsNamesTheStaffMemberWhoActed(t *testing.T) {
	t.Parallel()
	s := newInboxStack(t)
	workID := s.upload(t, "Moonlit Archive")
	s.takeDown(t, workID, "Copyright report under review")
	s.restrictProfile(t, "Impersonating another creator")
	s.fanOut(t, time.Now())

	for _, path := range []string{
		"/v1/notifications",
		"/v1/works/" + workID,
		"/v1/works?creator=" + apitest.CreatorHandle,
		"/v1/profiles/" + apitest.CreatorHandle,
		"/v1/auth/session",
	} {
		response := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(http.MethodGet, path, nil), s.creator))
		if response.Code != http.StatusOK {
			t.Fatalf("GET %s status = %d, want 200: %s", path, response.Code, response.Body.String())
		}
		if strings.Contains(response.Body.String(), staffHandle) {
			t.Errorf("GET %s names the staff member: %s", path, response.Body.String())
		}
	}

	record := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(
		http.MethodGet, "/v1/profiles/"+apitest.CreatorHandle+"/restricted", nil,
	), s.staff))
	if record.Code != http.StatusOK || !strings.Contains(record.Body.String(), `"restrictedBy":"`+staffHandle+`"`) {
		t.Fatalf("the restricted record staff read = %d %s, want it to keep the actor", record.Code, record.Body.String())
	}
}

func TestAnAccountRemovesOneEntryOrClearsItsWholeInbox(t *testing.T) {
	t.Parallel()
	s := newInboxStack(t)
	workID := s.upload(t, "Moonlit Archive")
	s.takeDown(t, workID, "Copyright report under review")
	s.restore(t, workID)
	s.takeDown(t, workID, "A second report")
	s.fanOut(t, time.Now())
	entries := s.inbox(t, s.creator, "").Items
	if len(entries) != 3 {
		t.Fatalf("inbox has %d entries, want 3", len(entries))
	}
	if got := s.unread(t, s.creator); got != 3 {
		t.Fatalf("unread before opening the inbox = %d, want 3", got)
	}
	if got := s.markRead(t, s.creator); got != http.StatusNoContent {
		t.Fatalf("mark read = %d, want 204", got)
	}

	if got := s.remove(t, s.staff, entries[0].ID); got != http.StatusNotFound {
		t.Fatalf("another account removing the entry = %d, want 404", got)
	}
	if got := s.remove(t, s.creator, entries[0].ID); got != http.StatusNoContent {
		t.Fatalf("remove = %d, want 204", got)
	}
	if got := s.remove(t, s.creator, entries[0].ID); got != http.StatusNotFound {
		t.Fatalf("removing the same entry again = %d, want 404", got)
	}
	kept := s.inbox(t, s.creator, "").Items
	if len(kept) != 2 || kept[0].ID != entries[1].ID || kept[1].ID != entries[2].ID {
		t.Fatalf("after removing one entry the inbox holds %+v", kept)
	}
	if got := s.unread(t, s.creator); got != 0 {
		t.Fatalf("unread after opening the inbox = %d, want 0", got)
	}

	cleared := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(http.MethodDelete, "/v1/notifications", nil), s.creator))
	if cleared.Code != http.StatusNoContent {
		t.Fatalf("clear = %d, want 204: %s", cleared.Code, cleared.Body.String())
	}
	if left := s.inbox(t, s.creator, ""); len(left.Items) != 0 || s.unread(t, s.creator) != 0 {
		t.Fatalf("after clearing the inbox holds %+v with %d unread", left.Items, s.unread(t, s.creator))
	}
	if staffInbox := s.inbox(t, s.staff, ""); len(staffInbox.Items) != 0 {
		t.Fatalf("clearing one inbox touched another: %+v", staffInbox.Items)
	}
}

func TestTheInboxNeedsAnAccount(t *testing.T) {
	t.Parallel()
	s := newInboxStack(t)
	for _, request := range []*http.Request{
		httptest.NewRequest(http.MethodGet, "/v1/notifications", nil),
		httptest.NewRequest(http.MethodGet, "/v1/notifications/unread", nil),
		apitest.BrowserMutation(httptest.NewRequest(http.MethodPost, "/v1/notifications/read", nil)),
		httptest.NewRequest(http.MethodGet, "/v1/notifications/stopped", nil),
		apitest.BrowserMutation(httptest.NewRequest(http.MethodPut, "/v1/notifications/stopped/work_recommended", nil)),
		apitest.BrowserMutation(httptest.NewRequest(http.MethodDelete, "/v1/notifications", nil)),
		apitest.BrowserMutation(httptest.NewRequest(
			http.MethodDelete, "/v1/notifications/44444444-4444-4444-8444-444444444444", nil,
		)),
	} {
		if response := apitest.Send(t, s.router, request); response.Code != http.StatusUnauthorized {
			t.Errorf("%s %s status = %d, want 401", request.Method, request.URL.Path, response.Code)
		}
	}
}

func TestACreatorHearsOnceWhoRecommendsTheirWorkUntilTheyStopIt(t *testing.T) {
	t.Parallel()
	s := newInboxStack(t)
	workID := apitest.PublishedCharacter(t, s.router, s.creator)
	recommend := func(method string) {
		t.Helper()
		path, body := "/v1/account/profile/recommendations", `{"workId":"`+workID+`"}`
		if method == http.MethodDelete {
			path, body = path+"/"+workID, ""
		}
		if got := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(t, method, path, body, s.staff)); got.Code != http.StatusOK {
			t.Fatalf("%s a recommendation = %d: %s", method, got.Code, got.Body.String())
		}
	}
	hears := func(want int, when string) {
		t.Helper()
		s.fanOut(t, time.Now().Add(time.Hour))
		if got := s.inbox(t, s.creator, "").Items; len(got) != want {
			t.Fatalf("%s the creator has %d entries, want %d: %+v", when, len(got), want, got)
		}
	}

	recommend(http.MethodPost)
	hears(1, "after a recommendation")
	recommend(http.MethodDelete)
	hears(0, "after it was taken back")
	recommend(http.MethodPost)
	hears(1, "after it was made again")

	stop := apitest.Authorized(httptest.NewRequest(http.MethodPut, "/v1/notifications/stopped/work_recommended", nil), s.creator)
	if got := apitest.Send(t, s.router, stop); got.Code != http.StatusNoContent {
		t.Fatalf("stopping recommendations = %d: %s", got.Code, got.Body.String())
	}
	s.markRead(t, s.creator)
	cleared := apitest.Authorized(httptest.NewRequest(http.MethodDelete, "/v1/notifications", nil), s.creator)
	apitest.Send(t, s.router, cleared)
	recommend(http.MethodDelete)
	recommend(http.MethodPost)
	hears(0, "after stopping them")
}

const (
	staffHandle = "night.staff"
)

type inboxStack struct {
	router        *gin.Engine
	works         *work.Service
	notifications *notify.Service
	outbox        *apitest.VerificationOutbox
	creator       *http.Cookie
	staff         *http.Cookie
}

type inboxEntry struct {
	ID        string     `json:"id"`
	Type      string     `json:"type"`
	CreatedAt time.Time  `json:"createdAt"`
	ReadAt    *time.Time `json:"readAt"`
	Work      *struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"work"`
	Reason string `json:"reason"`
	Update *struct {
		Number       int    `json:"number"`
		VersionLabel string `json:"versionLabel"`
		Summary      string `json:"summary"`
		Count        int    `json:"count"`
	} `json:"update"`
	SendTo []struct {
		ConnectedAppID string `json:"connectedAppId"`
		Name           string `json:"name"`
		AppName        string `json:"appName"`
	} `json:"sendTo"`
}

type inboxPage struct {
	Items      []inboxEntry `json:"items"`
	NextCursor *struct {
		Before   time.Time `json:"before"`
		BeforeID string    `json:"beforeId"`
	} `json:"nextCursor"`
}

func newInboxStack(t *testing.T) inboxStack {
	t.Helper()
	outbox := &apitest.VerificationOutbox{}
	router, pool, handlers := harness.NewRouterWithSenderPoolAndServices(t, 1<<20, api.DefaultDeadlines(), outbox)
	creator := apitest.VerifiedSignUp(t, router, outbox, "creator@example.com", apitest.CreatorHandle)
	staff := apitest.VerifiedSignUp(t, router, outbox, "staff@example.com", staffHandle)
	if _, err := pool.Exec(t.Context(), `update users set role = 'admin', two_step_since = now() where username = $1`, staffHandle); err != nil {
		t.Fatalf("make the staff account an admin: %v", err)
	}
	return inboxStack{
		router: router, works: handlers.Works, notifications: handlers.Notifications,
		outbox: outbox, creator: creator, staff: staff,
	}
}

func (s inboxStack) upload(t *testing.T, name string) string {
	t.Helper()
	metadata := apitest.ExampleMetadata(name)
	metadata["filename"] = "archive.lumitheme"
	return apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, s.router, s.creator, s.works, metadata, []byte(name)))
}

func (s inboxStack) takeDown(t *testing.T, workID, reason string) {
	t.Helper()
	body, err := json.Marshal(map[string]string{"reason": reason})
	if err != nil {
		t.Fatal(err)
	}
	response := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(
		t, http.MethodPut, "/v1/works/"+workID+"/takedown", string(body), s.staff,
	))
	if response.Code != http.StatusNoContent {
		t.Fatalf("takedown status = %d, want 204: %s", response.Code, response.Body.String())
	}
}

func (s inboxStack) restore(t *testing.T, workID string) {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodDelete, "/v1/works/"+workID+"/takedown", nil), s.staff,
	))
	if response.Code != http.StatusNoContent {
		t.Fatalf("restore status = %d, want 204: %s", response.Code, response.Body.String())
	}
}

func (s inboxStack) restrictProfile(t *testing.T, reason string) {
	t.Helper()
	body, err := json.Marshal(map[string]string{"reason": reason})
	if err != nil {
		t.Fatal(err)
	}
	response := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(
		t, http.MethodPut, "/v1/profiles/"+apitest.CreatorHandle+"/restricted", string(body), s.staff,
	))
	if response.Code != http.StatusOK {
		t.Fatalf("restrict status = %d, want 200: %s", response.Code, response.Body.String())
	}
}

func (s inboxStack) unread(t *testing.T, session *http.Cookie) int {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/notifications/unread", nil), session))
	if response.Code != http.StatusOK {
		t.Fatalf("unread status = %d, want 200: %s", response.Code, response.Body.String())
	}
	var counted struct {
		Count int `json:"count"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &counted); err != nil {
		t.Fatalf("decode unread count: %v", err)
	}
	return counted.Count
}

func (s inboxStack) markRead(t *testing.T, session *http.Cookie) int {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodPost, "/v1/notifications/read", nil), session,
	)).Code
}

func (s inboxStack) remove(t *testing.T, session *http.Cookie, entryID string) int {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodDelete, "/v1/notifications/"+entryID, nil), session,
	)).Code
}

func (s inboxStack) fanOut(t *testing.T, now time.Time) {
	t.Helper()
	if _, err := s.notifications.FanOut(t.Context(), now); err != nil {
		t.Fatalf("fan out: %v", err)
	}
}

func (s inboxStack) inbox(t *testing.T, session *http.Cookie, query string) inboxPage {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/notifications"+query, nil), session))
	if response.Code != http.StatusOK {
		t.Fatalf("inbox status = %d, want 200: %s", response.Code, response.Body.String())
	}
	var page inboxPage
	if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
		t.Fatalf("decode inbox: %v", err)
	}
	return page
}
