package api_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestCookieAuthenticatedMutationsRequireTheIllarinBrowserOrigin(t *testing.T) {
	t.Parallel()
	router, session := harness.NewVerifiedRouter(t)

	request := func(origin, marker string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(http.MethodPost, "/v1/auth/sign-out", nil)
		req.AddCookie(session)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		if marker != "" {
			req.Header.Set(api.BrowserHeader, marker)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	if rec := request("", ""); rec.Code != http.StatusForbidden {
		t.Fatalf("unmarked browser mutation = %d, want %d", rec.Code, http.StatusForbidden)
	}
	if rec := request("https://elsewhere.example", "1"); rec.Code != http.StatusForbidden {
		t.Fatalf("cross-origin browser mutation = %d, want %d", rec.Code, http.StatusForbidden)
	}
	if rec := request(apitest.BrowserOrigin, "1"); rec.Code != http.StatusNoContent {
		t.Fatalf("same-origin browser mutation = %d %s, want %d", rec.Code, rec.Body.String(), http.StatusNoContent)
	}
}

func TestAnotherSiteCannotSignAVisitorIn(t *testing.T) {
	t.Parallel()
	router := harness.NewRouter(t)
	apitest.SignUp(t, router, "stranger@example.com", "stranger")
	body := `{"email":"stranger@example.com","password":"correct horse battery staple"}`

	fromElsewhere := apitest.SendJSON(t, router, http.MethodPost, "/v1/auth/sign-in", body)
	if fromElsewhere.Code != http.StatusForbidden || len(fromElsewhere.Result().Cookies()) != 0 {
		t.Fatalf("sign-in from another site = %d %s, want 403 and no cookie", fromElsewhere.Code, fromElsewhere.Body.String())
	}
	if signedIn := apitest.SendFromSite(t, router, http.MethodPost, "/v1/auth/sign-in", body); signedIn.Code != http.StatusOK {
		t.Fatalf("sign-in from the site = %d %s, want 200", signedIn.Code, signedIn.Body.String())
	}
}
