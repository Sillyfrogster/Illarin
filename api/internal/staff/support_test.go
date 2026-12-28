package staff_test

import (
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/Sillyfrogster/Illarin/api/internal/support"
)

const ownerSupport = "/v1/staff/people/" + ownerHandle + "/support"

func newOwnedStack(t *testing.T) restrictedStack {
	t.Helper()
	stack := newRestrictedStack(t)
	if err := staff.SetOwner(t.Context(), stack.pool, "site.admin"); err != nil {
		t.Fatal(err)
	}
	return stack
}

func (s restrictedStack) supporters(t *testing.T) support.Supporters {
	t.Helper()
	return apitest.DecodeResponse[support.Supporters](t, s.get(t, s.owner, "/v1/support", http.StatusOK))
}

func TestGivenSupportRecorded(t *testing.T) {
	t.Parallel()
	stack := newOwnedStack(t)
	helper := stack.moderator(t)
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/people/site.helper/admin", "", http.StatusNoContent)
	stack.act(t, stack.admin, http.MethodPut, ownerSupport, `{"months":1,"reason":" "}`, http.StatusBadRequest)
	stack.act(t, stack.admin, http.MethodDelete, ownerSupport, `{"reason":"Nothing given yet."}`, http.StatusConflict)
	stack.act(t, stack.admin, http.MethodPut, ownerSupport, `{"months":1,"reason":"Drew the banner."}`, http.StatusNoContent)
	stack.act(t, stack.admin, http.MethodPut, ownerSupport, `{"months":0,"reason":"Draws every banner."}`, http.StatusNoContent)
	stack.act(t, stack.admin, http.MethodPut, ownerSupport, `{"months":3,"reason":"Again."}`, http.StatusConflict)
	if told := stack.told(t, ownerHandle); told != "support_given support_given" {
		t.Errorf("told %q", told)
	}
	if shown := stack.supporters(t).People; len(shown) != 1 || shown[0].Handle != ownerHandle || shown[0].Months != 1 {
		t.Fatalf("supporters = %+v", shown)
	}
	stack.act(t, stack.admin, http.MethodDelete, ownerSupport, `{"reason":"Gave it to the wrong person."}`, http.StatusNoContent)
	if shown := stack.supporters(t).People; len(shown) != 0 {
		t.Fatalf("supporters after ending = %+v", shown)
	}

	past := apitest.DecodeResponse[staff.Record](t, stack.get(t, stack.admin, "/v1/staff/record", http.StatusOK)).Entries
	said := []string{}
	for _, one := range past[:3] {
		said = append(said, string(one.Action)+" "+one.Reason)
	}
	want := []string{"end_support Gave it to the wrong person.", "give_support Draws every banner.", "give_support Drew the banner."}
	if !slices.Equal(said, want) || past[2].Until == nil || past[1].Until != nil {
		t.Errorf("record = %+v, want %q", past, want)
	}
	for _, path := range []string{"/v1/staff/record", "/v1/staff/people/" + ownerHandle} {
		if body := stack.get(t, helper, path, http.StatusOK).Body.String(); strings.Contains(body, "support") {
			t.Errorf("%s tells another admin about support: %s", path, body)
		}
	}
}

func TestSupportPageLeavesOut(t *testing.T) {
	t.Parallel()
	stack := newOwnedStack(t)
	stack.act(t, stack.admin, http.MethodPut, ownerSupport, `{"months":3,"reason":"Drew the banner."}`, http.StatusNoContent)
	stack.act(t, stack.owner, http.MethodPut, "/v1/account/support", `{"nameStyle":"gold","named":false,"siteColor":"teal"}`, http.StatusNoContent)
	if shown := stack.supporters(t); len(shown.People) != 0 || shown.Unnamed != 1 {
		t.Errorf("an unnamed supporter is shown: %+v", shown)
	}
	stack.act(t, stack.owner, http.MethodPut, "/v1/account/support", `{"nameStyle":"gold","named":true,"siteColor":"teal"}`, http.StatusNoContent)
	if shown := stack.supporters(t); len(shown.People) != 1 || shown.People[0].NameStyle != support.NameStyleGold {
		t.Errorf("a named supporter is missing: %+v", shown)
	}
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/people/"+ownerHandle+"/suspension", `{"days":7,"reason":"Spam."}`, http.StatusNoContent)
	if shown := stack.supporters(t); len(shown.People) != 0 || shown.Unnamed != 0 {
		t.Errorf("a suspended supporter is shown: %+v", shown)
	}
}

func TestOwnerToldOfClosedPayer(t *testing.T) {
	t.Parallel()
	stack := newOwnedStack(t)
	stack.member(t, "free@example.com", "never.paid")
	for _, sql := range []string{
		`insert into patreon_accounts (id, user_id) select 'payer', id from users where username = '` + ownerHandle + `'`,
		`insert into support_payments (id, patreon_id, starts_on, months, cents) values ('one', 'payer', (now() at time zone 'utc')::date, 1, 300)`,
	} {
		if _, err := stack.pool.Exec(t.Context(), sql); err != nil {
			t.Fatal(err)
		}
	}
	for _, handle := range []string{"never.paid", ownerHandle} {
		stack.act(t, stack.admin, http.MethodPut, "/v1/staff/people/"+handle+"/closing", `{"reason":"Spam."}`, http.StatusNoContent)
	}
	told := []string{}
	for _, one := range stack.outbox.Notices {
		if strings.Contains(one, "still pays") {
			told = append(told, one)
		}
	}
	if want := []string{"admin@example.com: " + ownerHandle + " still pays for Illarin"}; !slices.Equal(told, want) {
		t.Errorf("told %q, want %q", told, want)
	}
	list := apitest.DecodeResponse[staff.SupportList](t, stack.get(t, stack.admin, "/v1/staff/support", http.StatusOK)).People
	if len(list) != 1 || !list[0].Closed || list[0].Suspended {
		t.Errorf("a closed payer is listed as %+v", list)
	}
}
