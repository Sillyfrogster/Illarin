package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func init() {
	gin.SetMode(gin.TestMode)
}

func serveWithSession(t *testing.T, lookup Lookup, withCookie bool, handler gin.HandlerFunc) *httptest.ResponseRecorder {
	t.Helper()
	router := gin.New()
	router.GET("/", Sessions(lookup), handler)
	request := httptest.NewRequest(http.MethodGet, "/", nil)
	if withCookie {
		request.AddCookie(&http.Cookie{Name: SessionCookie, Value: "token"})
	}
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, request)
	return recorder
}

func refusal(t *testing.T, recorder *httptest.ResponseRecorder) string {
	t.Helper()
	var body struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode %q: %v", recorder.Body.String(), err)
	}
	return body.Error
}

func TestVerifiedAndAdminRefuseWithTheActionNamed(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name    string
		account Account
		check   func(*gin.Context, string) (Account, bool)
		action  string
		status  int
		message string
	}{
		{"unverified", Account{}, Verified, "uploading", http.StatusForbidden, "Verify your email before uploading."},
		{"verified", Account{EmailVerified: true}, Verified, "uploading", http.StatusOK, ""},
		{"not an admin", Account{EmailVerified: true, Role: RoleUser}, Admin, "restrict a profile", http.StatusForbidden, "Only an admin can restrict a profile."},
		{"admin without two-step", Account{EmailVerified: true, Role: RoleAdmin}, Admin, "restrict a profile", http.StatusForbidden, "Turn on two-step sign-in to use staff pages."},
		{"admin", Account{EmailVerified: true, Role: RoleAdmin, TwoStep: true}, Admin, "restrict a profile", http.StatusOK, ""},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			t.Parallel()
			lookup := func(context.Context, string) (*Account, error) { return &test.account, nil }
			recorder := serveWithSession(t, lookup, true, func(c *gin.Context) {
				if _, ok := test.check(c, test.action); ok {
					c.Status(http.StatusOK)
				}
			})
			if recorder.Code != test.status {
				t.Fatalf("status = %d, want %d: %s", recorder.Code, test.status, recorder.Body.String())
			}
			if test.message != "" && refusal(t, recorder) != test.message {
				t.Fatalf("refusal = %q, want %q", refusal(t, recorder), test.message)
			}
		})
	}
}
