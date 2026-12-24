package notify_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/gin-gonic/gin"
)

func TestAReaderFollowesAnWorkAndStopsFollowingIt(t *testing.T) {
	t.Parallel()
	s := newFollowStack(t)
	if got := s.followState(t, s.reader); got == nil || got.State != "none" {
		t.Fatalf("follow before following = %+v, want none", got)
	}

	if got := s.setFollow(t, s.reader, http.MethodPut); got.State != "following" {
		t.Fatalf("following answered %+v, want following", got)
	}
	if got := s.followState(t, s.reader); got == nil || got.State != "following" {
		t.Fatalf("follow after following = %+v, want following", got)
	}

	if got := s.setFollow(t, s.reader, http.MethodDelete); got.State != "stopped" {
		t.Fatalf("stopping answered %+v, want stopped", got)
	}
	if got := s.followState(t, s.reader); got == nil || got.State != "stopped" {
		t.Fatalf("follow after stopping = %+v, want stopped", got)
	}

	if got := s.setFollow(t, s.reader, http.MethodPut); got.State != "following" {
		t.Fatalf("following again answered %+v, want following", got)
	}
}

func TestAnOwnerNeitherFollowesNorLearnsWhoFollowesTheirWork(t *testing.T) {
	t.Parallel()
	s := newFollowStack(t)
	s.setFollow(t, s.reader, http.MethodPut)

	for _, method := range []string{http.MethodPut, http.MethodDelete} {
		if got := s.followAt(t, s.creator, method, s.workID); got.Code != http.StatusForbidden {
			t.Errorf("%s a follow on your own work = %d, want 403: %s", method, got.Code, got.Body.String())
		}
	}
	page := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/works/"+s.workID, nil), s.creator))
	if page.Code != http.StatusOK {
		t.Fatalf("owner's work page = %d, want 200: %s", page.Code, page.Body.String())
	}
	if body := page.Body.String(); strings.Contains(body, `"watch"`) || strings.Contains(body, readerHandle) {
		t.Fatalf("the owner's work page says something about follows: %s", body)
	}
}

const readerHandle = "moon.reader"

type followStack struct {
	router  *gin.Engine
	creator *http.Cookie
	reader  *http.Cookie
	workID  string
}

type workFollow struct {
	State string `json:"state"`
}

func newFollowStack(t *testing.T) followStack {
	t.Helper()
	outbox := &apitest.VerificationOutbox{}
	router, _, _ := harness.NewRouterWithSenderPoolAndServices(t, 1<<20, api.DefaultDeadlines(), outbox)
	creator := apitest.VerifiedSignUp(t, router, outbox, "creator@example.com", apitest.CreatorHandle)
	reader := apitest.VerifiedSignUp(t, router, outbox, "reader@example.com", readerHandle)
	return followStack{
		router: router, creator: creator, reader: reader,
		workID: apitest.PublishedCharacter(t, router, creator),
	}
}

func (s followStack) followState(t *testing.T, session *http.Cookie) *workFollow {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/v1/works/"+s.workID, nil)
	if session != nil {
		request = apitest.Authorized(request, session)
	}
	response := apitest.Send(t, s.router, request)
	if response.Code != http.StatusOK {
		t.Fatalf("work page status = %d, want 200: %s", response.Code, response.Body.String())
	}
	var page struct {
		Follow *workFollow `json:"watch"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
		t.Fatalf("decode work page: %v", err)
	}
	return page.Follow
}

func (s followStack) followAt(t *testing.T, session *http.Cookie, method, workID string) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(method, "/v1/works/"+workID+"/follow", nil), session))
}

func (s followStack) setFollow(t *testing.T, session *http.Cookie, method string) workFollow {
	t.Helper()
	response := s.followAt(t, session, method, s.workID)
	if response.Code != http.StatusOK {
		t.Fatalf("%s follow status = %d, want 200: %s", method, response.Code, response.Body.String())
	}
	var follow workFollow
	if err := json.Unmarshal(response.Body.Bytes(), &follow); err != nil {
		t.Fatalf("decode follow: %v", err)
	}
	return follow
}
