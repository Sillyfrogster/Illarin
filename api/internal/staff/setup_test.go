package staff_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/setup"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/google/uuid"
)

func (s restrictedStack) setup(t *testing.T, maker *http.Cookie) string {
	t.Helper()
	written := setup.SetupPage{Name: "Evenings"}
	for range 2 {
		written.Items = append(written.Items, setup.SetupPicking{Work: uuid.MustParse(apitest.PublishedCharacter(t, s.router, s.owner))})
	}
	made := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(t, http.MethodPost, "/v1/setups", apitest.JSONText(t, written), maker))
	id := apitest.DecodeResponse[setup.NewSetup](t, made).ID.String()
	s.act(t, maker, http.MethodPost, "/v1/setups/"+id+"/publish", `{"place":"listed"}`, http.StatusNoContent)
	return id
}

func (s restrictedStack) opens(t *testing.T, id string) bool {
	t.Helper()
	return apitest.Send(t, s.router, httptest.NewRequest(http.MethodGet, "/v1/setups/"+id, nil)).Code == http.StatusOK
}

func TestReportedSetupTakenDown(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	maker := stack.member(t, "maker@example.com", "maker")
	id := stack.setup(t, maker)
	path := "/v1/setups/" + id
	stack.act(t, stack.owner, http.MethodPost, path+"/reports", `{"reason":"spam"}`, http.StatusNoContent)
	stack.act(t, maker, http.MethodPost, path+"/reports", `{"reason":"spam"}`, http.StatusForbidden)

	cases := apitest.DecodeResponse[staff.Cases](t, stack.get(t, moderator, "/v1/staff/cases", http.StatusOK))
	if len(cases.Cases) != 1 || cases.Cases[0].Work == nil || cases.Cases[0].Work.Type != "setup" || cases.Cases[0].Handle != "maker" {
		t.Fatalf("staff read %+v", cases.Cases)
	}
	stack.act(t, moderator, http.MethodPut, path+"/takedown", `{"reason":"Links to a scam."}`, http.StatusNoContent)
	if stack.opens(t, id) {
		t.Fatal("a visitor still opens it")
	}
	stack.get(t, moderator, path, http.StatusOK)
	own := apitest.DecodeResponse[setup.Setup](t, stack.get(t, maker, path, http.StatusOK))
	if own.Takedown == nil || own.Takedown.Reason != "Links to a scam." {
		t.Fatalf("the maker reads %+v", own.Takedown)
	}
	if left := apitest.DecodeResponse[staff.Cases](t, stack.get(t, moderator, "/v1/staff/cases", http.StatusOK)); len(left.Cases) != 0 {
		t.Fatalf("the report is still open: %+v", left.Cases)
	}
	stack.act(t, maker, http.MethodPost, path+"/takedown/again", `{"note":"I took the link out."}`, http.StatusNoContent)
	stack.act(t, maker, http.MethodPost, path+"/takedown/again", `{"note":"Please."}`, http.StatusConflict)
	stack.act(t, moderator, http.MethodDelete, path+"/takedown", "", http.StatusNoContent)
	if !stack.opens(t, id) {
		t.Fatal("the setup did not come back")
	}
}

func TestModeratorKeptFromOwnSetup(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	id := stack.setup(t, moderator)
	path := "/v1/setups/" + id
	stack.act(t, stack.owner, http.MethodPost, path+"/reports", `{"reason":"spam"}`, http.StatusNoContent)
	form := claimOn(id, "mara@quill.example")
	form.Links = []string{"https://illarin.com/s/" + id + "/evenings"}
	stack.ask(t, form)

	if seen := apitest.DecodeResponse[staff.Cases](t, stack.get(t, moderator, "/v1/staff/cases", http.StatusOK)); len(seen.Cases) != 0 {
		t.Errorf("a moderator reads a report about their own setup: %+v", seen.Cases)
	}
	if seen := stack.sentRequests(t, moderator); len(seen) != 0 {
		t.Errorf("a moderator reads a request about their own setup: %+v", seen)
	}
	stack.act(t, moderator, http.MethodPut, path+"/takedown", `{"reason":"Mine."}`, http.StatusForbidden)
	if len(stack.sentRequests(t, stack.admin)) != 1 {
		t.Error("an admin can't read the request")
	}
}
