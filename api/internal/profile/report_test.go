package profile_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestASignedInPersonReportsAProfileUpToTwentyTimesAnHour(t *testing.T) {
	t.Parallel()
	s := newPortfolioStack(t)
	reader := s.reader(t, "reader@example.com", "moon.reader")
	path := "/v1/profiles/" + creatorHandle + "/reports"
	send := func(session *http.Cookie, body string) *httptest.ResponseRecorder {
		t.Helper()
		return apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(t, http.MethodPost, path, body, session))
	}

	for _, refused := range []struct {
		name, body string
		session    *http.Cookie
		status     int
	}{
		{"an unknown reason", `{"reason":"boring"}`, reader, http.StatusBadRequest},
		{"something else without a note", `{"reason":"other"}`, reader, http.StatusBadRequest},
		{"their own profile", `{"reason":"spam"}`, s.creator, http.StatusForbidden},
	} {
		if got := send(refused.session, refused.body); got.Code != refused.status {
			t.Errorf("%s = %d, want %d: %s", refused.name, got.Code, refused.status, got.Body.String())
		}
	}
	signedOut := apitest.BrowserMutation(httptest.NewRequest(http.MethodPost, path, nil))
	if got := apitest.Send(t, s.router, signedOut); got.Code != http.StatusUnauthorized {
		t.Errorf("signed out = %d, want 401", got.Code)
	}

	for sent := range 20 {
		if got := send(reader, `{"reason":"other","note":"This is my art."}`); got.Code != http.StatusNoContent {
			t.Fatalf("report %d = %d, want 204: %s", sent+1, got.Code, got.Body.String())
		}
	}
	if got := send(reader, `{"reason":"spam"}`); got.Code != http.StatusTooManyRequests {
		t.Fatalf("report 21 = %d, want 429", got.Code)
	}
	var kept int
	if err := s.pool.QueryRow(t.Context(), `
		select count(*) from reports report
		  join users about on about.id = report.profile_id and about.username = $1
		  join users sender on sender.id = report.reporter_id and sender.username = 'moon.reader'
		 where report.note = 'This is my art.'`, creatorHandle).Scan(&kept); err != nil {
		t.Fatal(err)
	}
	if kept != 20 {
		t.Fatalf("kept %d reports, want 20", kept)
	}
}
