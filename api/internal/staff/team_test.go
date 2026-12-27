package staff_test

import (
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
)

func TestOnlyAdminChoosesModerators(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	helper := stack.moderator(t)
	const owner, other = "/v1/staff/people/" + ownerHandle + "/moderator", "/v1/staff/people/site.helper/moderator"

	stack.act(t, helper, http.MethodPut, owner, "", http.StatusForbidden)
	stack.act(t, stack.owner, http.MethodPut, owner, "", http.StatusForbidden)
	stack.get(t, helper, "/v1/staff/team", http.StatusForbidden)
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/people/nobody.here/moderator", "", http.StatusNotFound)
	stack.act(t, stack.admin, http.MethodPut, other, "", http.StatusConflict)
	stack.act(t, stack.admin, http.MethodDelete, "/v1/staff/people/site.admin/moderator", "", http.StatusConflict)
	apitest.SignUp(t, stack.router, "new@example.com", "un.verified")
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/people/un.verified/moderator", "", http.StatusConflict)

	stack.act(t, stack.admin, http.MethodPut, owner, "", http.StatusNoContent)
	stack.get(t, stack.owner, "/v1/staff/cases", http.StatusForbidden)
	team := apitest.DecodeResponse[staff.Team](t, stack.get(t, stack.admin, "/v1/staff/team", http.StatusOK))
	if len(team.Members) != 3 || len(team.Alerts) != 2 {
		t.Fatalf("team = %+v", team)
	}
	stack.act(t, stack.admin, http.MethodDelete, other, "", http.StatusNoContent)
	stack.get(t, helper, "/v1/staff/cases", http.StatusForbidden)
}

func TestOwnerChoosesAdmins(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	helper := stack.moderator(t)
	if err := staff.SetOwner(t.Context(), stack.pool, "site.admin"); err != nil {
		t.Fatal(err)
	}
	const other, itself = "/v1/staff/people/site.helper/admin", "/v1/staff/people/site.admin/admin"

	stack.act(t, stack.admin, http.MethodPut, other, "", http.StatusNoContent)
	stack.act(t, helper, http.MethodPut, "/v1/staff/people/"+ownerHandle+"/admin", "", http.StatusForbidden)
	stack.act(t, helper, http.MethodDelete, itself, "", http.StatusForbidden)
	stack.act(t, helper, http.MethodDelete, "/v1/staff/people/site.admin/moderator", "", http.StatusConflict)
	stack.act(t, stack.admin, http.MethodDelete, itself, "", http.StatusConflict)

	stack.act(t, stack.admin, http.MethodDelete, other, "", http.StatusNoContent)
	stack.get(t, helper, "/v1/staff/cases", http.StatusForbidden)
	past := apitest.DecodeResponse[staff.Record](t, stack.get(t, stack.admin, "/v1/staff/record", http.StatusOK)).Entries
	if len(past) != 2 || past[0].Action != staff.ActionRemoveAdmin || past[0].Handle != "site.helper" || past[0].By != "site.admin" {
		t.Errorf("record = %+v", past)
	}
}

func TestSetOwnerKeepsOne(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	apitest.SignUp(t, stack.router, "new@example.com", "un.verified")
	for _, one := range []struct {
		handle, owner string
		err           error
	}{
		{"site.admin", "site.admin", nil},
		{"un.verified", "site.admin", staff.ErrCannotJoin},
		{"nobody.here", "site.admin", staff.ErrProfileNotFound},
		{ownerHandle, ownerHandle, nil},
	} {
		if err := staff.SetOwner(t.Context(), stack.pool, one.handle); !errors.Is(err, one.err) {
			t.Fatalf("SetOwner(%s) = %v, want %v", one.handle, err, one.err)
		}
		var owner string
		if err := stack.pool.QueryRow(t.Context(), `select username from users where is_owner`).Scan(&owner); err != nil || owner != one.owner {
			t.Errorf("after %s the owner is %q, want %q: %v", one.handle, owner, one.owner, err)
		}
	}
}

type discordChannel struct{ posts []string }

func (d *discordChannel) RoundTrip(request *http.Request) (*http.Response, error) {
	body, err := io.ReadAll(request.Body)
	d.posts = append(d.posts, string(body))
	return &http.Response{StatusCode: http.StatusNoContent, Body: http.NoBody}, err
}

func TestReportAlertNamesNobody(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	helper := stack.moderator(t)
	reader := stack.member(t, "reader@example.com", "moon.reader")
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	const hook = "https://discord.com/api/webhooks/1234567890123456789/abcdefghijklmnopqrstuvwx"

	stack.act(t, helper, http.MethodPut, "/v1/staff/alerts/reports/discord", `{"address":"`+hook+`"}`, http.StatusForbidden)
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/alerts/reports/discord", `{"address":"https://example.com/hook"}`, http.StatusBadRequest)
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/alerts/reports/email", `{"address":"not an address"}`, http.StatusBadRequest)
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/alerts/reports/discord", `{"address":"`+hook+`"}`, http.StatusNoContent)
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/alerts/reports/email", `{"address":"team@example.com"}`, http.StatusNoContent)
	if shown := stack.get(t, stack.admin, "/v1/staff/team", http.StatusOK).Body.String(); strings.Contains(shown, "webhooks") {
		t.Fatalf("the team page gave the webhook address away: %s", shown)
	}

	report := `{"reason":"minors","note":"Look at the third greeting."}`
	stack.act(t, reader, http.MethodPost, "/v1/works/"+workID+"/reports", report, http.StatusNoContent)
	stack.act(t, helper, http.MethodPost, "/v1/works/"+workID+"/reports", report, http.StatusNoContent)
	stack.act(t, reader, http.MethodPost, "/v1/profiles/site.helper/reports", `{"reason":"spam"}`, http.StatusNoContent)

	channel, outbox := &discordChannel{}, &apitest.VerificationOutbox{}
	alerts := apitest.NewAlerts(stack.pool, outbox, &http.Client{Transport: channel})
	if err := alerts.SendDue(t.Context()); err != nil {
		t.Fatal(err)
	}
	said := strings.Join(channel.posts, "\n")
	if len(channel.posts) != 2 || len(outbox.Notices) != 2 {
		t.Fatalf("%d Discord posts and %d emails, want 2 of each: %s", len(channel.posts), len(outbox.Notices), said)
	}
	if !strings.Contains(said, "Urgent report") || !strings.Contains(said, "Sexual content involving minors") {
		t.Errorf("the alert doesn't say what is wrong: %s", said)
	}
	for _, private := range []string{"moon.reader", "third greeting", "site.helper"} {
		if strings.Contains(said, private) {
			t.Errorf("the alert says %q: %s", private, said)
		}
	}
}
