package download_test

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/google/uuid"
)

func TestAccountCopyHoldsOnlyOwnWorks(t *testing.T) {
	t.Parallel()
	_, router, session, _ := harness.NewVerifiedRoutersWithService(t, 1<<20, api.DefaultDeadlines())
	const secret = "Only its owner reads this."
	apitest.PublishTwoPromptPreset(t, router, session, uuid.New(), uuid.New(), "Answer plainly.", secret)

	refused := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/v1/account/copy", nil))
	if refused.Code != http.StatusUnauthorized {
		t.Fatalf("signed-out copy = %d, want 401", refused.Code)
	}

	mine := accountCopy(t, router, session)
	if !strings.Contains(mine["account.json"], `"handle"`) || strings.Contains(mine["account.json"], "argon2") {
		t.Fatalf("account.json = %s", mine["account.json"])
	}
	page, file := "", ""
	for name, body := range mine {
		if strings.HasSuffix(name, "/work.json") {
			page = body
		} else if strings.HasPrefix(name, "works/") && strings.Contains(body, secret) {
			file = name
		}
	}
	if !strings.Contains(page, secret) || file == "" {
		t.Fatalf("the owner's copy is missing the private prompt: %v", mine)
	}
	if left, some := mine["not-included.txt"]; some {
		t.Fatalf("the copy left something out: %s", left)
	}

	stranger := apitest.SignUp(t, router, "other@example.com", "other.reader")
	for name, body := range accountCopy(t, router, stranger) {
		if strings.Contains(body, secret) || strings.HasPrefix(name, "works/") {
			t.Fatalf("%s reached somebody else's copy", name)
		}
	}
}

func accountCopy(t *testing.T, router http.Handler, session *http.Cookie) map[string]string {
	t.Helper()
	response := httptest.NewRecorder()
	router.ServeHTTP(response, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/account/copy", nil), session))
	if response.Code != http.StatusOK {
		t.Fatalf("copy = %d: %s", response.Code, response.Body.String())
	}
	return zipFiles(t, response.Body.Bytes())
}

func zipFiles(t *testing.T, body []byte) map[string]string {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatal(err)
	}
	files := map[string]string{}
	for _, one := range archive.File {
		opened, err := one.Open()
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(opened)
		if err != nil {
			t.Fatal(err)
		}
		files[one.Name] = string(body)
	}
	return files
}
