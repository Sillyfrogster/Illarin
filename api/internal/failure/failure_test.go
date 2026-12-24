package failure_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest/full"
	"github.com/Sillyfrogster/Illarin/api/internal/failure"
	"github.com/Sillyfrogster/Illarin/api/internal/health"
	"github.com/jackc/pgx/v5/pgxpool"
)

type site struct {
	router http.Handler
	pool   *pgxpool.Pool
	admin  *http.Cookie
	reader *http.Cookie
}

func newSite(t *testing.T) site {
	t.Helper()
	outbox := &apitest.VerificationOutbox{}
	router, pool := full.Harness.NewRouterWithSenderAndPool(t, 1<<20, api.DefaultDeadlines(), outbox)
	reader := apitest.VerifiedSignUp(t, router, outbox, "reader@example.com", "moon.reader")
	admin := apitest.VerifiedSignUp(t, router, outbox, "admin@example.com", "site.admin")
	apitest.SetRole(t, pool, "site.admin", "admin")
	if _, err := pool.Exec(t.Context(), `update alert_channels set email = 'team@example.com' where kind = 'trouble'`); err != nil {
		t.Fatal(err)
	}
	return site{router: router, pool: pool, admin: admin, reader: reader}
}

func (s site) get(t *testing.T, session *http.Cookie, path string) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(http.MethodGet, path, nil), session))
}

func (s site) list(t *testing.T, query string) failure.Failures {
	t.Helper()
	return apitest.DecodeResponse[failure.Failures](t, s.get(t, s.admin, "/v1/staff/errors"+query))
}

func (s site) alerts(t *testing.T) (titles []string) {
	t.Helper()
	if err := s.pool.QueryRow(t.Context(), `
		select coalesce(array_agg(title order by created_at), '{}') from alert_posts where kind = 'trouble'
	`).Scan(&titles); err != nil {
		t.Fatal(err)
	}
	return titles
}

func TestAnAdminFindsWhatBrokeByTheCodeAVisitorWasShown(t *testing.T) {
	t.Parallel()
	s := newSite(t)
	if _, err := s.pool.Exec(t.Context(), `alter table staff_record rename to staff_record_gone`); err != nil {
		t.Fatal(err)
	}
	broken := s.get(t, s.admin, "/v1/staff/record")
	code := regexp.MustCompile(`Error ([0-9A-Z]{6})\.`).FindStringSubmatch(broken.Body.String())
	if broken.Code != http.StatusInternalServerError || code == nil || strings.Contains(broken.Body.String(), "staff_record") {
		t.Fatalf("the visitor was shown %d %s", broken.Code, broken.Body.String())
	}
	if refused := s.get(t, s.reader, "/v1/staff/errors"); refused.Code != http.StatusForbidden {
		t.Fatalf("a reader opened the errors: %d", refused.Code)
	}
	found := s.list(t, "?find="+strings.ToLower(code[1]))
	if len(found.Failures) != 1 || !strings.Contains(found.Failures[0].Why, "staff_record") ||
		found.Failures[0].Place != "GET /v1/staff/record" {
		t.Fatalf("looking up %s found %+v", code[1], found)
	}

	fix := "/v1/staff/errors/" + found.Failures[0].ID.String() + "/fixed"
	if fixed := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(t, http.MethodPut, fix, "", s.admin)); fixed.Code != http.StatusNoContent {
		t.Fatalf("mark as fixed = %d", fixed.Code)
	}
	if now := s.list(t, ""); now.Open != 0 || now.Fixed != 1 || len(now.Failures) != 0 {
		t.Fatalf("after fixing: %+v", now)
	}
	for range 9 {
		s.get(t, s.admin, "/v1/staff/record")
	}
	again := s.list(t, "")
	if len(again.Failures) != 1 || again.Failures[0].Days[29] != 10 || len(again.Failures[0].Codes) != 5 {
		t.Fatalf("after it broke again: %+v", again)
	}
	s.get(t, s.admin, "/v1/staff/record")
	if told := s.alerts(t); len(told) != 1 || !strings.HasPrefix(told[0], "Keeps breaking") {
		t.Fatalf("alerts = %v, want one", told)
	}

	if err := failure.NewService(s.pool).Clean(t.Context(), time.Now().AddDate(0, 0, 31)); err != nil {
		t.Fatal(err)
	}
	if left := s.list(t, ""); left.Open != 0 {
		t.Fatalf("kept after 31 days: %+v", left)
	}
}

func TestAPageThatFailsInTheBrowserIsKeptWithoutItsSecrets(t *testing.T) {
	t.Parallel()
	s := newSite(t)
	sent := apitest.SendJSON(t, s.router, http.MethodPost, "/v1/failures",
		`{"page":"https://illarin.test/reset-password?token=very-secret","why":"no user wren@example.com","digest":"123456789"}`)
	if sent.Code != http.StatusOK || !strings.Contains(sent.Body.String(), "123456789") {
		t.Fatalf("send a page failure = %d %s", sent.Code, sent.Body.String())
	}
	shown := s.get(t, s.admin, "/v1/staff/errors?find=123456789").Body.String()
	if !strings.Contains(shown, `"/reset-password"`) || strings.Contains(shown, "secret") || strings.Contains(shown, "wren") {
		t.Fatalf("staff are shown %s", shown)
	}
}

type brokenSender struct{ account.EmailSender }

func (brokenSender) SendVerification(context.Context, string, string) error {
	return errors.New("SMTP 535")
}

func TestStaffHearAboutAFailedBackupAndEmailsThatStopSending(t *testing.T) {
	t.Parallel()
	s := newSite(t)
	running := health.NewService(s.pool, health.Disk{Path: t.TempDir()})
	read := func() health.Health {
		return apitest.DecodeResponse[health.Health](t, s.get(t, s.admin, "/v1/staff/health"))
	}
	if err := running.BackupRan(t.Context(), true, nil); err != nil {
		t.Fatal(err)
	}
	if now := read(); now.BackupLate || now.BackupFailed || now.Backup == nil {
		t.Fatalf("after a good backup: %+v", now)
	}
	if err := running.BackupRan(t.Context(), true, errors.New("no space")); err != nil {
		t.Fatal(err)
	}
	if now := read(); !now.BackupFailed || now.Errors != 1 {
		t.Fatalf("after a failed backup: %+v", now)
	}
	if _, err := s.pool.Exec(t.Context(), `update health set good_at = now() - interval '14 hours' where name = 'backup'`); err != nil {
		t.Fatal(err)
	}
	if err := running.Check(t.Context()); err != nil {
		t.Fatal(err)
	}

	sender := running.Watch(brokenSender{})
	for range 3 {
		if err := sender.SendVerification(t.Context(), "wren@example.com", "https://illarin.test"); err == nil {
			t.Fatal("a failed email was reported as sent")
		}
	}
	if now := read(); !now.EmailFailing {
		t.Fatalf("after three failed emails: %+v", now)
	}
	told := s.alerts(t)
	for _, title := range []string{"The backup failed", "The backup is late", "Emails aren't sending"} {
		if !slices.Contains(told, title) {
			t.Errorf("alerts = %q, without %q", told, title)
		}
	}
}
