package blog_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type blogStack struct {
	router   *gin.Engine
	pool     *pgxpool.Pool
	handlers apitest.Services
	outbox   *apitest.VerificationOutbox
	admin    *http.Cookie
}

type profileAvatar struct {
	URL    string `json:"url"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
}

type blogCategory struct {
	ID       string `json:"id"`
	Slug     string `json:"slug"`
	Label    string `json:"label"`
	Position int    `json:"position"`
	Retired  bool   `json:"retired"`
}

type blogCategoryList struct {
	Categories []blogCategory `json:"categories"`
}

type writer struct {
	AccountID   string         `json:"accountId"`
	Handle      string         `json:"handle"`
	DisplayName string         `json:"displayName"`
	Avatar      *profileAvatar `json:"avatar"`
	Restricted  bool           `json:"restricted"`
	Since       time.Time      `json:"since"`
}

type writerList struct {
	Writers []writer `json:"writers"`
}

type blogWorkspace struct {
	Handle     string         `json:"handle"`
	Admin      bool           `json:"admin"`
	Writer     bool           `json:"writer"`
	Categories []blogCategory `json:"categories"`
}

type contributor struct {
	handle  string
	session *http.Cookie
	writer  writer
}

func (s blogStack) contributor(t *testing.T, email, handle string) contributor {
	t.Helper()
	session := s.member(t, email, handle)
	return contributor{handle: handle, session: session, writer: s.switchedOn(t, handle)}
}

func newBlogStack(t *testing.T) blogStack {
	t.Helper()
	outbox := &apitest.VerificationOutbox{}
	router, pool, handlers := harness.NewRouterWithSenderPoolAndServices(
		t, 1<<20, api.DefaultDeadlines(), outbox,
	)
	session := apitest.VerifiedSignUp(t, router, outbox, "admin@example.com", "blog.admin")
	apitest.SetRole(t, pool, "blog.admin", "admin")
	return blogStack{router: router, pool: pool, handlers: handlers, outbox: outbox, admin: session}
}

func (s blogStack) member(t *testing.T, email, handle string) *http.Cookie {
	t.Helper()
	return apitest.VerifiedSignUp(t, s.router, s.outbox, email, handle)
}

func jsonRequest(t *testing.T, method, target, body string) *http.Request {
	t.Helper()
	request := httptest.NewRequest(method, target, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	return request
}

func (s blogStack) categories(t *testing.T) []blogCategory {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/blog/categories", nil), s.admin,
	))
	if response.Code != http.StatusOK {
		t.Fatalf("list categories status = %d: %s", response.Code, response.Body.String())
	}
	var listed blogCategoryList
	if err := json.Unmarshal(response.Body.Bytes(), &listed); err != nil {
		t.Fatalf("decode categories: %v", err)
	}
	return listed.Categories
}

func (s blogStack) categoryBySlug(t *testing.T, slug string) blogCategory {
	t.Helper()
	for _, category := range s.categories(t) {
		if category.Slug == slug {
			return category
		}
	}
	t.Fatalf("no seeded category with the slug %q", slug)
	return blogCategory{}
}

func (s blogStack) switchOn(t *testing.T, session *http.Cookie, handle string) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(jsonRequest(t,
		http.MethodPost, "/v1/blog/writers", `{"handle":"`+handle+`"}`,
	), session))
}

func (s blogStack) switchedOn(t *testing.T, handle string) writer {
	t.Helper()
	response := s.switchOn(t, s.admin, handle)
	if response.Code != http.StatusCreated {
		t.Fatalf("switch %s on status = %d: %s", handle, response.Code, response.Body.String())
	}
	var made writer
	if err := json.Unmarshal(response.Body.Bytes(), &made); err != nil {
		t.Fatalf("decode writer: %v", err)
	}
	return made
}

func (s blogStack) switchOff(t *testing.T, session *http.Cookie, accountID string) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodDelete, "/v1/blog/writers/"+accountID, nil), session,
	))
}

func (s blogStack) writers(t *testing.T) []writer {
	t.Helper()
	listed := apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/blog/writers", nil), s.admin,
	))
	if listed.Code != http.StatusOK {
		t.Fatalf("list writers status = %d: %s", listed.Code, listed.Body.String())
	}
	var found writerList
	if err := json.Unmarshal(listed.Body.Bytes(), &found); err != nil {
		t.Fatalf("decode writers: %v", err)
	}
	return found.Writers
}

func (s blogStack) listPosts(t *testing.T, session *http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/blog/posts", nil), session,
	))
}

func (s blogStack) readPost(t *testing.T, session *http.Cookie, id string) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/blog/posts/"+id, nil), session,
	))
}

func (s blogStack) workspace(t *testing.T, session *http.Cookie) blogWorkspace {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/blog/workspace", nil), session,
	))
	if response.Code != http.StatusOK {
		t.Fatalf("read workspace status = %d: %s", response.Code, response.Body.String())
	}
	var open blogWorkspace
	if err := json.Unmarshal(response.Body.Bytes(), &open); err != nil {
		t.Fatalf("decode workspace: %v", err)
	}
	return open
}

func TestOnlyAnAdminManagesCategoriesAndWriters(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	outsider := stack.member(t, "outsider@example.com", "blog.outsider")
	announcement := stack.categoryBySlug(t, "announcement")

	for _, role := range []string{"user", "moderator"} {
		apitest.SetRole(t, stack.pool, "blog.outsider", role)
		for _, path := range []string{"/v1/blog/categories", "/v1/blog/writers"} {
			refused := apitest.Send(t, stack.router, apitest.Authorized(
				httptest.NewRequest(http.MethodGet, path, nil), outsider,
			))
			if refused.Code != http.StatusForbidden {
				t.Fatalf("%s read of %s = %d, want 403", role, path, refused.Code)
			}
		}
		relabelled := apitest.Send(t, stack.router, apitest.Authorized(jsonRequest(t,
			http.MethodPatch, "/v1/blog/categories/"+announcement.ID, `{"label":"News"}`,
		), outsider))
		if relabelled.Code != http.StatusForbidden {
			t.Fatalf("%s relabel category = %d, want 403", role, relabelled.Code)
		}
		if switched := stack.switchOn(t, outsider, "blog.outsider"); switched.Code != http.StatusForbidden {
			t.Fatalf("%s switch on = %d, want 403: %s", role, switched.Code, switched.Body.String())
		}
	}
}

func TestTheWriterSwitchNeedsAVerifiedAccountAndStaysOnWhenTurnedOnTwice(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	stack.member(t, "writer@example.com", "verified.writer")
	apitest.SignUp(t, stack.router, "unverified@example.com", "unverified.writer")

	if unverified := stack.switchOn(t, stack.admin, "unverified.writer"); unverified.Code != http.StatusBadRequest {
		t.Fatalf("unverified switch on status = %d, want 400: %s", unverified.Code, unverified.Body.String())
	}
	if missing := stack.switchOn(t, stack.admin, "nobody.here"); missing.Code != http.StatusNotFound {
		t.Fatalf("unknown handle status = %d, want 404", missing.Code)
	}

	first := stack.switchedOn(t, "verified.writer")
	again := stack.switchedOn(t, "verified.writer")
	if again.AccountID != first.AccountID || !again.Since.Equal(first.Since) {
		t.Fatalf("switching on twice made a second writer: %+v then %+v", first, again)
	}
	if listed := stack.writers(t); len(listed) != 1 {
		t.Fatalf("writers = %+v, want one", listed)
	}
}

func TestTheWriterSwitchOpensAndClosesYourPostsAndTheEditor(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	session := stack.member(t, "switched@example.com", "switched.writer")
	announcement := stack.categoryBySlug(t, "announcement")
	start := `{"categoryId":"` + announcement.ID + `","title":"Hello"}`

	if open := stack.workspace(t, session); open.Writer || open.Admin {
		t.Fatalf("workspace before the switch = %+v", open)
	}
	if posts := stack.listPosts(t, session); posts.Code != http.StatusForbidden {
		t.Fatalf("Your posts before the switch = %d, want 403", posts.Code)
	}
	if started := stack.start(t, session, start); started.Code != http.StatusForbidden {
		t.Fatalf("editor before the switch = %d, want 403", started.Code)
	}

	made := stack.switchedOn(t, "switched.writer")
	if open := stack.workspace(t, session); !open.Writer || len(open.Categories) != 3 {
		t.Fatalf("workspace with the switch on = %+v", open)
	}
	if posts := stack.listPosts(t, session); posts.Code != http.StatusOK {
		t.Fatalf("Your posts with the switch on = %d: %s", posts.Code, posts.Body.String())
	}
	draft := stack.started(t, session, start)
	if draft.Author.Handle != "switched.writer" {
		t.Fatalf("draft author = %+v", draft.Author)
	}

	if off := stack.switchOff(t, stack.admin, made.AccountID); off.Code != http.StatusNoContent {
		t.Fatalf("switch off status = %d: %s", off.Code, off.Body.String())
	}
	if twice := stack.switchOff(t, stack.admin, made.AccountID); twice.Code != http.StatusNotFound {
		t.Fatalf("second switch off status = %d, want 404", twice.Code)
	}
	if open := stack.workspace(t, session); open.Writer {
		t.Fatalf("workspace after the switch = %+v", open)
	}
	if posts := stack.listPosts(t, session); posts.Code != http.StatusForbidden {
		t.Fatalf("Your posts after the switch = %d, want 403", posts.Code)
	}
	if reopened := stack.readPost(t, session, draft.ID); reopened.Code != http.StatusForbidden {
		t.Fatalf("editor after the switch = %d, want 403", reopened.Code)
	}
	if listed := stack.writers(t); len(listed) != 0 {
		t.Fatalf("writers after the switch = %+v", listed)
	}

	var role string
	var verified bool
	err := stack.pool.QueryRow(context.Background(), `
		select role, email_verified_at is not null from users where username = 'switched.writer'
	`).Scan(&role, &verified)
	if err != nil {
		t.Fatalf("read the account: %v", err)
	}
	if role != "user" || !verified {
		t.Fatalf("the switch changed the account: role %q, verified %v", role, verified)
	}
}
