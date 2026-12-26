package api_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestAppApprovalMustComeFromIllarin(t *testing.T) {
	t.Parallel()
	router := harness.NewRouter(t)
	for _, target := range []string{
		"/v1/connect/requests/ABCD-EFGH/approve",
		"/v1/connect/authorizations/some-code/deny",
	} {
		rec := apitest.Send(t, router, httptest.NewRequest(http.MethodPost, target, nil))
		if rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "Open this action from Illarin") {
			t.Errorf("%s = %d %s, want 403 asking to open it from Illarin", target, rec.Code, rec.Body.String())
		}
	}
}
