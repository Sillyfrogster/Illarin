package staff_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
)

func (s restrictedStack) get(t *testing.T, session *http.Cookie, path string, status int) *httptest.ResponseRecorder {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(http.MethodGet, path, nil), session))
	if response.Code != status {
		t.Fatalf("GET %s status = %d, want %d: %s", path, response.Code, status, response.Body.String())
	}
	return response
}

func TestOnlyStaffLookUpPeopleAndOnlyAdminsSeeOrSearchEmails(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.member(t, "helper@example.com", "site.helper")
	apitest.SetRole(t, stack.pool, "site.helper", "moderator")

	for _, path := range []string{"/v1/staff/people", "/v1/staff/people/" + ownerHandle, "/v1/staff/record"} {
		stack.get(t, stack.owner, path, http.StatusForbidden)
	}
	const byEmail = "/v1/staff/people?find=owner@example"
	if found := apitest.DecodeResponse[staff.People](t, stack.get(t, stack.admin, byEmail, http.StatusOK)); len(found.People) != 1 ||
		found.People[0].Handle != ownerHandle || found.People[0].Email != "owner@example.com" {
		t.Fatalf("an admin's search by email = %+v, want the owner", found.People)
	}
	if found := apitest.DecodeResponse[staff.People](t, stack.get(t, moderator, byEmail, http.StatusOK)); len(found.People) != 0 {
		t.Fatalf("a moderator's search by email found %+v", found.People)
	}
	all := apitest.DecodeResponse[staff.People](t, stack.get(t, moderator, "/v1/staff/people", http.StatusOK))
	if all.Everyone != 3 || len(all.People) != 3 {
		t.Fatalf("a moderator sees %d of %d people, want 3", len(all.People), all.Everyone)
	}
	one := apitest.DecodeResponse[staff.PersonDetails](t, stack.get(t, moderator, "/v1/staff/people/"+ownerHandle, http.StatusOK))
	for _, person := range append(all.People, one.Person) {
		if person.Email != "" {
			t.Fatalf("a moderator was shown an email address for %s", person.Handle)
		}
	}
}

func TestAnAdminTurnsOffALostTwoStepSignInWithAReasonOnRecord(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	ctx := context.Background()
	if _, err := stack.pool.Exec(ctx, `
		with on_now as (
			update users set two_step_since = now(), two_step_secret = '\x01' where id = $1 returning id
		)
		insert into backup_codes (user_id, code_hash) select id, '\x02' from on_now
	`, stack.ownerID); err != nil {
		t.Fatalf("turn on two-step sign-in: %v", err)
	}
	moderator := stack.member(t, "helper@example.com", "site.helper")
	apitest.SetRole(t, stack.pool, "site.helper", "moderator")

	turnOff := func(session *http.Cookie, handle, reason string) int {
		return apitest.Send(t, stack.router, apitest.AuthorizedJSONRequest(t, http.MethodDelete,
			"/v1/staff/people/"+handle+"/two-step", apitest.JSONText(t, map[string]string{"reason": reason}), session)).Code
	}
	if got := turnOff(moderator, ownerHandle, "They asked."); got != http.StatusForbidden {
		t.Fatalf("moderator status = %d, want 403", got)
	}
	if got := turnOff(stack.admin, ownerHandle, "  "); got != http.StatusBadRequest {
		t.Fatalf("status without a reason = %d, want 400", got)
	}
	if got := turnOff(stack.admin, "site.admin", "Mine."); got != http.StatusConflict {
		t.Fatalf("status for their own account = %d, want 409", got)
	}
	if got := turnOff(stack.admin, ownerHandle, "Answered from the account's email."); got != http.StatusNoContent {
		t.Fatalf("admin status = %d, want 204", got)
	}
	var off bool
	if err := stack.pool.QueryRow(ctx, `
		select two_step_since is null and two_step_secret is null
		       and not exists (select from backup_codes where user_id = users.id) from users where id = $1
	`, stack.ownerID).Scan(&off); err != nil || !off {
		t.Fatalf("two-step sign-in is off = %v, %v", off, err)
	}
	past := apitest.DecodeResponse[staff.PersonDetails](t, stack.get(t, stack.admin, "/v1/staff/people/"+ownerHandle, http.StatusOK)).Record
	if len(past) != 1 || past[0].Action != staff.ActionTurnOffTwoStep || past[0].By != "site.admin" ||
		past[0].Reason != "Answered from the account's email." {
		t.Fatalf("record = %+v, want who turned it off and why", past)
	}
}

func TestEveryDecisionStaysOnRecordAfterItIsLifted(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	stack.restrict(t, stack.admin, ownerHandle, "Impersonating another creator.")
	stack.restore(t, stack.admin, ownerHandle)
	for _, step := range []struct{ method, body string }{
		{http.MethodPut, `{"reason":"Copyright report under review"}`}, {http.MethodDelete, ``},
	} {
		if done := apitest.Send(t, stack.router, apitest.AuthorizedJSONRequest(
			t, step.method, "/v1/works/"+workID+"/takedown", step.body, stack.admin,
		)); done.Code != http.StatusNoContent {
			t.Fatalf("%s takedown status = %d: %s", step.method, done.Code, done.Body.String())
		}
	}
	record := apitest.DecodeResponse[staff.Record](t, stack.get(t, stack.admin, "/v1/staff/record", http.StatusOK))
	want := []staff.Action{staff.ActionRestoreWork, staff.ActionTakeDown, staff.ActionRestoreProfile, staff.ActionRestrictProfile}
	if len(record.Entries) != len(want) {
		t.Fatalf("record = %+v, want %d entries", record.Entries, len(want))
	}
	for at, entry := range record.Entries {
		if entry.Action != want[at] || entry.By != "site.admin" || entry.Handle != ownerHandle {
			t.Fatalf("entry %d = %+v, want %s by the admin about the owner", at, entry, want[at])
		}
	}
	if taken := record.Entries[1]; taken.Reason != "Copyright report under review" || taken.WorkID == nil || taken.WorkID.String() != workID {
		t.Fatalf("takedown entry = %+v, want its work and its reason", taken)
	}
	next := apitest.DecodeResponse[staff.Record](t, stack.get(t, stack.admin,
		"/v1/staff/record?after="+record.Entries[1].ID.String(), http.StatusOK))
	if len(next.Entries) != 2 || next.Entries[0].ID != record.Entries[2].ID {
		t.Fatalf("the page after the takedown = %+v, want the two older entries", next.Entries)
	}
}
