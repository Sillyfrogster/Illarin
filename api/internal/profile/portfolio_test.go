package profile_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

const creatorHandle = "moon.creator"

func TestOnlyOwnPublicWorksFeatured(t *testing.T) {
	t.Parallel()
	s := newPortfolioStack(t)
	draft := apitest.StartCharacter(t, s.router, s.creator).ID
	unlisted := apitest.PublishedCharacter(t, s.router, s.creator)
	s.setVisibility(t, unlisted, "unlisted")
	other := s.reader(t, "other@example.com", "other.creator")
	theirs := apitest.PublishedCharacter(t, s.router, other)

	for name, id := range map[string]string{"draft": draft, "unlisted": unlisted, "another creator's": theirs} {
		if got := s.feature(t, id); got.Code != http.StatusBadRequest {
			t.Errorf("featuring a %s work = %d, want 400: %s", name, got.Code, got.Body.String())
		}
	}
}

func TestHiddenWorkLeavesFeatured(t *testing.T) {
	t.Parallel()
	s := newPortfolioStack(t)
	kept := apitest.PublishedCharacter(t, s.router, s.creator)
	hidden := apitest.PublishedCharacter(t, s.router, s.creator)
	gone := apitest.PublishedCharacter(t, s.router, s.creator)
	s.feature(t, kept, hidden, gone)

	s.setVisibility(t, hidden, "unlisted")
	deleted := apitest.Send(t, s.router, apitest.BrowserRequest(t, http.MethodDelete, "/v1/works/"+gone, nil, s.creator))
	if deleted.Code != http.StatusNoContent {
		t.Fatalf("delete status = %d, want 204: %s", deleted.Code, deleted.Body.String())
	}

	shown := s.profile(t, nil)
	if len(shown.Featured) != 1 || shown.Featured[0].ID != kept {
		t.Fatalf("featured = %+v, want only the kept work", shown.Featured)
	}
	if shown.Works != 1 {
		t.Fatalf("works = %d, want 1", shown.Works)
	}
}

func TestRestrictedProfileHidesFeatured(t *testing.T) {
	t.Parallel()
	s := newPortfolioStack(t)
	apitest.Send(t, s.router, apitest.Authorized(apitest.BannerUploadRequest(t, apitest.PNG(t, 600, 200)), s.creator))
	apitest.SaveProfile(t, s.router, s.creator,
		`{"displayName":"","biography":"","contactEmail":"","links":[],"look":{"added":[{"id":"text-1","text":"Links to a scam."}]}}`)
	s.feature(t, apitest.PublishedCharacter(t, s.router, s.creator))
	staff := s.reader(t, "staff@example.com", "moon.staff")
	apitest.SetRole(t, s.pool, "moon.staff", "admin")
	restricted := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(
		t, http.MethodPut, "/v1/profiles/"+creatorHandle+"/restricted", `{"reason":"Links to a scam."}`, staff,
	))
	if restricted.Code != http.StatusOK && restricted.Code != http.StatusNoContent {
		t.Fatalf("restrict status = %d: %s", restricted.Code, restricted.Body.String())
	}

	shown := s.profile(t, nil)
	if !shown.Restricted || shown.Banner != nil || shown.Tint != "" || len(shown.Featured) != 0 || string(shown.Look) != "{}" {
		t.Fatalf("restricted profile still shows banner %+v tint %q featured %+v look %s", shown.Banner, shown.Tint, shown.Featured, shown.Look)
	}
	if shown.Works != 1 {
		t.Fatalf("works = %d, want the published work still counted", shown.Works)
	}
}

type portfolioStack struct {
	router        *gin.Engine
	pool          *pgxpool.Pool
	notifications *notify.Service
	outbox        *apitest.VerificationOutbox
	creator       *http.Cookie
}

type portfolioProfile struct {
	apitest.PublicProfile
	Status  string            `json:"status"`
	Reviews map[string]string `json:"reviews"`
	Banner  *struct {
		URL    string `json:"url"`
		Width  int    `json:"width"`
		Height int    `json:"height"`
	} `json:"banner"`
	Tint     string `json:"tint"`
	Featured []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"featured"`
	RecentVersions []struct {
		WorkID  string `json:"workId"`
		Number  int    `json:"number"`
		Summary string `json:"summary"`
	} `json:"recentVersions"`
	Recommendations []struct {
		ID      string `json:"id"`
		Creator string `json:"creator"`
	} `json:"recommendations"`
	RecommendationCount int   `json:"recommendationCount"`
	Works               int   `json:"works"`
	Followers           int   `json:"followers"`
	Following           *bool `json:"following"`
	IsOwner             bool  `json:"isOwner"`
	Restricted          bool  `json:"restricted"`
}

func newPortfolioStack(t *testing.T) portfolioStack {
	t.Helper()
	outbox := &apitest.VerificationOutbox{}
	router, pool, services := harness.NewRouterWithSenderPoolAndServices(t, 1<<20, api.DefaultDeadlines(), outbox)
	creator := apitest.VerifiedSignUp(t, router, outbox, "creator@example.com", creatorHandle)
	return portfolioStack{
		router: router, pool: pool, notifications: services.Notifications, outbox: outbox, creator: creator,
	}
}

func (s portfolioStack) reader(t *testing.T, email, handle string) *http.Cookie {
	t.Helper()
	return apitest.VerifiedSignUp(t, s.router, s.outbox, email, handle)
}

func (s portfolioStack) profile(t *testing.T, session *http.Cookie) portfolioProfile {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/v1/profiles/"+creatorHandle, nil)
	if session != nil {
		request = apitest.Authorized(request, session)
	}
	response := apitest.Send(t, s.router, request)
	if response.Code != http.StatusOK {
		t.Fatalf("profile status = %d, want 200: %s", response.Code, response.Body.String())
	}
	var shown portfolioProfile
	if err := json.Unmarshal(response.Body.Bytes(), &shown); err != nil {
		t.Fatalf("decode profile: %v", err)
	}
	return shown
}

func (s portfolioStack) feature(t *testing.T, ids ...string) *httptest.ResponseRecorder {
	t.Helper()
	quoted := make([]string, 0, len(ids))
	for _, id := range ids {
		quoted = append(quoted, fmt.Sprintf("%q", id))
	}
	return apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(
		t, http.MethodPut, "/v1/account/profile/featured",
		`{"workIds":[`+strings.Join(quoted, ",")+`]}`, s.creator,
	))
}

func (s portfolioStack) setVisibility(t *testing.T, workID, visibility string) {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(
		t, http.MethodPut, "/v1/works/"+workID+"/visibility", `{"visibility":"`+visibility+`"}`, s.creator,
	))
	if response.Code != http.StatusNoContent {
		t.Fatalf("set visibility = %d, want 204: %s", response.Code, response.Body.String())
	}
}
