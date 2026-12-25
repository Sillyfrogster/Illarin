package staff_test

import (
	"archive/zip"
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
)

const (
	suspension = "/v1/staff/people/" + ownerHandle + "/suspension"
	closing    = "/v1/staff/people/" + ownerHandle + "/closing"
	password   = "correct horse battery staple"
)

func (s restrictedStack) lock(t *testing.T, session *http.Cookie) *account.AccountLock {
	t.Helper()
	return apitest.DecodeResponse[account.SessionState](t, s.get(t, session, "/v1/auth/session", http.StatusOK)).Lock
}

func (s restrictedStack) signIn(t *testing.T) *http.Cookie {
	t.Helper()
	entered := apitest.SendFromSite(t, s.router, http.MethodPost, "/v1/auth/sign-in",
		`{"email":"owner@example.com","password":"`+password+`"}`)
	if entered.Code != http.StatusOK {
		t.Fatalf("sign in = %d: %s", entered.Code, entered.Body.String())
	}
	return entered.Result().Cookies()[0]
}

func (s restrictedStack) app(t *testing.T, token string) int {
	t.Helper()
	return apitest.Send(t, s.router, apitest.AsApp(t, http.MethodGet, "/v1/connected-apps/me", token, nil)).Code
}

func TestOnlyAnAdminLocksAnAccountAndNeverAStaffOne(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	helper := stack.moderator(t)

	stack.act(t, helper, http.MethodPut, suspension, `{"reason":"Spam.","days":7}`, http.StatusForbidden)
	stack.act(t, helper, http.MethodPut, closing, `{"reason":"Spam."}`, http.StatusForbidden)
	stack.act(t, stack.admin, http.MethodPut, suspension, `{"reason":" ","days":7}`, http.StatusBadRequest)
	stack.act(t, stack.admin, http.MethodPut, suspension, `{"reason":"Spam.","days":3}`, http.StatusBadRequest)
	for _, handle := range []string{"site.helper", "site.admin"} {
		stack.act(t, stack.admin, http.MethodPut, "/v1/staff/people/"+handle+"/suspension", `{"reason":"Spam.","days":1}`, http.StatusConflict)
		stack.act(t, stack.admin, http.MethodPut, "/v1/staff/people/"+handle+"/closing", `{"reason":"Spam."}`, http.StatusConflict)
	}
	if held := stack.lock(t, stack.owner); held != nil {
		t.Fatalf("a refused change locked the account: %+v", held)
	}
}

func TestASuspendedPersonCanOnlyReadWhyCopyTheirDataAndDeleteTheirAccount(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	linked := apitest.ConnectApp(t, stack.router, stack.owner, "lumiverse", "Desk", []string{"work:receive"})
	reader := stack.member(t, "reader@example.com", "moon.reader")
	stack.act(t, reader, http.MethodPost, "/v1/profiles/"+ownerHandle+"/reports", `{"reason":"spam"}`, http.StatusNoContent)

	stack.act(t, stack.admin, http.MethodPut, suspension, `{"reason":"Posting ads.","days":7}`, http.StatusNoContent)

	held := stack.lock(t, stack.signIn(t))
	if held == nil || held.Closed || held.Reason != "Posting ads." || held.Until == nil || time.Until(*held.Until) < 6*24*time.Hour {
		t.Fatalf("what they read = %+v", held)
	}
	stack.get(t, reader, "/v1/works/"+workID, http.StatusOK)
	stack.get(t, stack.owner, "/v1/account/copy", http.StatusOK)
	stack.get(t, stack.owner, "/v1/connected-apps", http.StatusForbidden)
	stack.act(t, stack.owner, http.MethodPost, "/v1/works/"+workID+"/reports", `{"reason":"spam"}`, http.StatusForbidden)
	stack.act(t, stack.owner, http.MethodPatch, "/v1/account/handle", `{"handle":"new.name"}`, http.StatusForbidden)
	if code := stack.app(t, linked.AccessToken); code != http.StatusUnauthorized {
		t.Errorf("their linked app got %d, want 401", code)
	}
	if told := stack.told(t, "moon.reader"); !strings.Contains(told, "report") {
		t.Errorf("the reporter was told %q", told)
	}
	if open := stack.cases(t, stack.admin, "waiting"); len(open.Cases) != 0 {
		t.Errorf("suspending left the report open: %+v", open.Cases)
	}

	stack.act(t, stack.admin, http.MethodDelete, suspension, "", http.StatusNoContent)
	stack.get(t, stack.owner, "/v1/connected-apps", http.StatusOK)
	stack.act(t, stack.admin, http.MethodPut, suspension, `{"reason":"Again.","days":1}`, http.StatusNoContent)
	if _, err := stack.pool.Exec(t.Context(), `update account_locks set until = now() - interval '1 minute'`); err != nil {
		t.Fatal(err)
	}
	stack.get(t, stack.owner, "/v1/connected-apps", http.StatusOK)

	stack.act(t, stack.admin, http.MethodPut, suspension, `{"reason":"For good.","days":0}`, http.StatusNoContent)
	stack.act(t, stack.owner, http.MethodPost, "/v1/account/closing", `{"password":"`+password+`"}`, http.StatusNoContent)
}

func TestAClosedAccountDisappearsAndOnlyAnAdminBringsItBack(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	reader := stack.member(t, "reader@example.com", "moon.reader")
	stack.act(t, reader, http.MethodPost, "/v1/works/"+workID+"/reports", `{"reason":"spam"}`, http.StatusNoContent)

	stack.act(t, stack.admin, http.MethodPut, closing, `{"reason":"Selling stolen works."}`, http.StatusNoContent)
	stack.act(t, stack.admin, http.MethodPut, closing, `{"reason":"Twice."}`, http.StatusConflict)

	stack.get(t, reader, "/v1/works/"+workID, http.StatusNotFound)
	stack.get(t, reader, "/v1/profiles/"+ownerHandle, http.StatusNotFound)
	if open := stack.cases(t, stack.admin, "waiting"); len(open.Cases) != 0 {
		t.Errorf("closing left a report open: %+v", open.Cases)
	}
	held := stack.lock(t, stack.owner)
	if held == nil || !held.Closed || held.Reason != "Selling stolen works." || !held.MayCopy {
		t.Fatalf("what they read = %+v", held)
	}
	stack.act(t, stack.owner, http.MethodDelete, "/v1/account/closing", "", http.StatusForbidden)
	stack.act(t, stack.owner, http.MethodPost, "/v1/account/closing", `{"password":"`+password+`"}`, http.StatusForbidden)
	copied := stack.get(t, stack.owner, "/v1/account/copy", http.StatusOK)
	archive, err := zip.NewReader(bytes.NewReader(copied.Body.Bytes()), int64(copied.Body.Len()))
	if err != nil {
		t.Fatal(err)
	}
	holdsWork := false
	for _, one := range archive.File {
		holdsWork = holdsWork || strings.HasSuffix(one.Name, "/work.json")
	}
	if !holdsWork {
		t.Error("the copy left their works out")
	}

	stack.act(t, stack.admin, http.MethodDelete, closing, "", http.StatusNoContent)
	stack.get(t, reader, "/v1/works/"+workID, http.StatusOK)
	stack.get(t, stack.owner, "/v1/connected-apps", http.StatusOK)
	var barred int
	if err := stack.pool.QueryRow(t.Context(), `select count(*) from barred_sign_ups`).Scan(&barred); err != nil || barred != 0 {
		t.Errorf("reopening left %d ways to sign up barred (%v)", barred, err)
	}
}

func TestAnAccountClosedOverMinorsGetsNoCopyAndNobodySignsUpWithItsEmailAgain(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	stack.act(t, stack.admin, http.MethodPut, closing, `{"reason":"Sexual content involving minors.","noCopy":true}`, http.StatusNoContent)
	stack.get(t, stack.owner, "/v1/account/copy", http.StatusForbidden)

	accounts := apitest.NewAccounts(stack.pool, stack.outbox, nil, nil)
	if err := accounts.RemoveClosed(t.Context(), time.Now().Add(31*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	var left int
	if err := stack.pool.QueryRow(t.Context(), `select count(*) from users where id = $1`, stack.ownerID).Scan(&left); err != nil || left != 0 {
		t.Fatalf("the account is still there after 31 days (%v)", err)
	}
	if again := apitest.SignUpRequest(t, stack.router, "Owner@example.com", "someone.else"); again.Code != http.StatusForbidden {
		t.Fatalf("signing up again = %d, want 403: %s", again.Code, again.Body.String())
	}
	other := stack.member(t, "other@example.com", "other.person")
	stack.act(t, other, http.MethodPatch, "/v1/account/email",
		`{"email":"owner@example.com","password":"`+password+`"}`, http.StatusForbidden)

	entries := apitest.DecodeResponse[staff.Record](t, stack.get(t, stack.admin, "/v1/staff/record", http.StatusOK)).Entries
	if len(entries) != 1 || entries[0].Action != staff.ActionCloseAccount {
		t.Errorf("record = %+v", entries)
	}
}

func TestThePeoplePageCountsAndFindsLockedAccounts(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	stack.member(t, "reader@example.com", "moon.reader")
	stack.act(t, stack.admin, http.MethodPut, closing, `{"reason":"Spam."}`, http.StatusNoContent)
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/people/moon.reader/suspension", `{"reason":"Ads.","days":0}`, http.StatusNoContent)

	for show, handle := range map[string]string{"closed": ownerHandle, "suspended": "moon.reader"} {
		found := apitest.DecodeResponse[staff.People](t, stack.get(t, stack.admin, "/v1/staff/people?show="+show, http.StatusOK))
		if found.Suspended != 1 || found.Closed != 1 || found.Closing != 0 || len(found.People) != 1 || found.People[0].Handle != handle {
			t.Errorf("%s = %+v", show, found)
		}
	}
	signedOut := apitest.Send(t, stack.router, httptest.NewRequest(http.MethodGet, "/v1/staff/people", nil))
	if signedOut.Code != http.StatusUnauthorized {
		t.Errorf("signed out = %d, want 401", signedOut.Code)
	}
}
