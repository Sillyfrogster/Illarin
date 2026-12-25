package main

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest/full"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// an address not listed here has to refuse anyone who is not signed in
var openToEveryone = regexp.MustCompile(`^(GET /(healthz|readyz|protocol)` +
	`|GET /(download|media|send|delivery)/.*` +
	`|(GET|POST) /v1/auth/.*` +
	`|GET /v1/(apps|formats|build-choices|suggestions|posts|posts/:slug|post-categories|profiles/:handle)` +
	`|GET /v1/(works|assets)(/:id(/media|/(updates|versions)(/comparison|/:number/downloads)?)?)?` +
	`|POST /v1/works/:id/views` +
	`|POST /v1/(visits|failures)` +
	`|POST /v1/(connect|link)/(requests|authorizations|poll|token))$`)

var (
	staffOnly = regexp.MustCompile(`/v1/staff/|/(takedown|takedown/final|withhold|adult)$`)
	adminOnly = regexp.MustCompile(`/v1/staff/(alerts|errors|health|team)|/v1/staff/people/:handle/|DELETE /v1/staff/works` +
		`|/v1/(blog|publication)/(categories|writers)|GET /v1/(blog|publication)/posts$|/posts/:id/(address|byline)$` +
		`|/v1/profiles/:handle/restrict`)
)

// these settings read what was typed before they look for the account
var typed = map[string]string{
	"/v1/account/app-preference":  `{"app":"any"}`,
	"/v1/account/email":           `{"email":"new@example.com","password":"correct horse battery staple"}`,
	"/v1/account/handle":          `{"handle":"new.handle"}`,
	"/v1/account/nsfw-preference": `{"preference":"hidden"}`,
	"/v1/account/nsfw-visibility": `{"visibility":"hidden"}`,
	"/v1/account/password":        `{"password":"correct horse battery staple"}`,
}

func TestEveryPrivateAddressRefusesAStranger(t *testing.T) {
	t.Parallel()
	router := full.Harness.NewRouter(t)
	for _, route := range addresses(router) {
		if openToEveryone.MatchString(route.Method + " " + route.Path) {
			continue
		}
		if answer := call(router, route, uuid.NewString(), nil); answer.Code != http.StatusUnauthorized {
			t.Errorf("%s %s answers a stranger with %d %s", route.Method, route.Path, answer.Code, answer.Body.String())
		}
	}
}

func TestStaffAddressesRefuseEveryoneElse(t *testing.T) {
	t.Parallel()
	outbox := &apitest.VerificationOutbox{}
	router, pool := full.Harness.NewRouterWithSenderAndPool(t, 1<<20, api.DefaultDeadlines(), outbox)
	member := apitest.VerifiedSignUp(t, router, outbox, "member@example.com", "member")
	moderator := apitest.VerifiedSignUp(t, router, outbox, "moderator@example.com", "moderator")
	apitest.SetRole(t, pool, "moderator", "moderator")
	unproven := apitest.VerifiedSignUp(t, router, outbox, "unproven@example.com", "unproven")
	apitest.SetRole(t, pool, "unproven", "admin")
	if _, err := pool.Exec(t.Context(), `update users set two_step_since = null where username = 'unproven'`); err != nil {
		t.Fatal(err)
	}
	for _, route := range addresses(router) {
		name := route.Method + " " + route.Path
		forAdmins := adminOnly.MatchString(name)
		if !forAdmins && !staffOnly.MatchString(name) {
			continue
		}
		refused := map[string]*http.Cookie{"a member": member, "an admin without two-step sign-in": unproven}
		if forAdmins {
			refused["a moderator"] = moderator
		}
		for who, session := range refused {
			if answer := call(router, route, uuid.NewString(), session); answer.Code != http.StatusForbidden {
				t.Errorf("%s answers %s with %d %s", name, who, answer.Code, answer.Body.String())
			}
		}
	}
}

func TestNobodyElseReachesAPrivateDraft(t *testing.T) {
	t.Parallel()
	outbox := &apitest.VerificationOutbox{}
	router, _ := full.Harness.NewRouterWithSenderAndPool(t, 1<<20, api.DefaultDeadlines(), outbox)
	owner := apitest.VerifiedSignUp(t, router, outbox, "owner@example.com", "owner")
	draft := apitest.StartCharacter(t, router, owner)
	member := apitest.VerifiedSignUp(t, router, outbox, "member@example.com", "member")
	for _, route := range addresses(router) {
		if !strings.Contains(route.Path, "/:id") || strings.HasSuffix(route.Path, "/views") ||
			!regexp.MustCompile(`^(/v1/works|/v1/assets|/download)/`).MatchString(route.Path) {
			continue
		}
		answer := call(router, route, draft.ID, member)
		if answer.Code < http.StatusBadRequest && strings.TrimSpace(answer.Body.String()) != "null" {
			t.Errorf("%s %s answers another member with %d %s", route.Method, route.Path, answer.Code, answer.Body.String())
		}
	}
}

func addresses(router *gin.Engine) []gin.RouteInfo {
	listed := []gin.RouteInfo{}
	for _, route := range router.Routes() {
		if route.Method != http.MethodOptions && route.Method != http.MethodHead {
			listed = append(listed, route)
		}
	}
	return listed
}

func call(router http.Handler, route gin.RouteInfo, work string, session *http.Cookie) *httptest.ResponseRecorder {
	parts := strings.Split(route.Path, "/")
	for i, part := range parts {
		switch {
		case part == ":handle":
			parts[i] = "owner"
		case part == ":number":
			parts[i] = "1"
		case part == ":id":
			parts[i] = work
		case strings.HasPrefix(part, ":"):
			parts[i] = uuid.NewString()
		}
	}
	body := typed[route.Path]
	if body == "" {
		body = "{}"
	}
	request := apitest.BrowserMutation(httptest.NewRequest(route.Method, strings.Join(parts, "/"), strings.NewReader(body)))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Drafted-Changes-Version", "1")
	if session != nil {
		request.AddCookie(session)
	}
	answer := httptest.NewRecorder()
	router.ServeHTTP(answer, request)
	return answer
}
