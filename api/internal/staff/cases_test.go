package staff_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/google/uuid"
)

func (s restrictedStack) act(t *testing.T, session *http.Cookie, method, path, body string, status int) {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(t, method, path, body, session))
	if response.Code != status {
		t.Fatalf("%s %s status = %d, want %d: %s", method, path, response.Code, status, response.Body.String())
	}
}

func (s restrictedStack) moderator(t *testing.T) *http.Cookie {
	t.Helper()
	session := s.member(t, "helper@example.com", "site.helper")
	apitest.SetRole(t, s.pool, "site.helper", "moderator")
	return session
}

func (s restrictedStack) cases(t *testing.T, session *http.Cookie, show string) staff.Cases {
	t.Helper()
	return apitest.DecodeResponse[staff.Cases](t, s.get(t, session, "/v1/staff/cases?show="+show, http.StatusOK))
}

func (s restrictedStack) told(t *testing.T, handle string) string {
	t.Helper()
	var types string
	if err := s.pool.QueryRow(t.Context(), `
		select coalesce(string_agg(type, ' ' order by recorded_at, type), '') from notification_events
		 where account_id = (select id from users where username = $1)
	`, handle).Scan(&types); err != nil {
		t.Fatal(err)
	}
	return types
}

func TestAReportIsRefusedWithoutWhatStaffNeed(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	reader := stack.member(t, "reader@example.com", "moon.reader")
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	work, profile := "/v1/works/"+workID+"/reports", "/v1/profiles/"+ownerHandle+"/reports"

	stack.act(t, reader, http.MethodPost, work, `{"reason":"boring"}`, http.StatusBadRequest)
	stack.act(t, reader, http.MethodPost, work, `{"reason":"other"}`, http.StatusBadRequest)
	stack.act(t, reader, http.MethodPost, work, `{"reason":"stolen","original":"javascript:alert(1)"}`, http.StatusBadRequest)
	stack.act(t, reader, http.MethodPost, profile, `{"reason":"adult"}`, http.StatusBadRequest)
	stack.act(t, reader, http.MethodPost, "/v1/works/"+uuid.NewString()+"/reports", `{"reason":"spam"}`, http.StatusNotFound)
	stack.act(t, stack.owner, http.MethodPost, work, `{"reason":"spam"}`, http.StatusForbidden)
	stack.act(t, stack.owner, http.MethodPost, profile, `{"reason":"spam"}`, http.StatusForbidden)
	signedOut := apitest.BrowserMutation(httptest.NewRequest(http.MethodPost, work, nil))
	if got := apitest.Send(t, stack.router, signedOut); got.Code != http.StatusUnauthorized {
		t.Errorf("signed out = %d, want 401", got.Code)
	}

	if _, err := stack.pool.Exec(t.Context(), `
		with filled as (insert into cases (account_id, outcome, closed_at)
			select $1, 'cleared', now() from generate_series(1, 20) returning id)
		insert into reports (case_id, reporter_id, reason) select filled.id, users.id, 'spam' from filled, users
		 where users.username = 'moon.reader'
	`, stack.ownerID); err != nil {
		t.Fatal(err)
	}
	stack.act(t, reader, http.MethodPost, work, `{"reason":"spam"}`, http.StatusTooManyRequests)
}

func TestReportsOfOneWorkAreOneCaseThatAModeratorEndsAndEveryReporterHears(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	work := "/v1/works/" + workID
	for _, handle := range []string{"moon.reader", "sun.reader"} {
		reader := stack.member(t, handle+"@example.com", handle)
		stack.act(t, reader, http.MethodPost, work+"/reports", `{"reason":"spam"}`, http.StatusNoContent)
		stack.act(t, reader, http.MethodPost, work+"/reports", `{"reason":"harmful","note":"It asks for keys."}`, http.StatusNoContent)
	}
	found := stack.cases(t, moderator, "urgent")
	if len(found.Cases) != 1 || found.Cases[0].Reports != 2 || found.Cases[0].Work == nil || found.Cases[0].Work.ID.String() != workID {
		t.Fatalf("urgent cases = %+v, want one about the work with two reports", found.Cases)
	}
	id := found.Cases[0].ID.String()
	stack.get(t, stack.owner, "/v1/staff/cases/"+id, http.StatusForbidden)
	stack.act(t, stack.owner, http.MethodPut, "/v1/staff/cases/"+id+"/cleared", `{}`, http.StatusForbidden)

	stack.act(t, moderator, http.MethodPut, work+"/takedown", `{"reason":"It steals keys."}`, http.StatusNoContent)
	stack.act(t, moderator, http.MethodPut, "/v1/staff/cases/"+id+"/cleared", `{}`, http.StatusNotFound)
	if open := stack.cases(t, moderator, "open"); len(open.Cases) != 0 || open.Counts.Open != 0 {
		t.Fatalf("open cases after the takedown = %+v", open)
	}
	if done := stack.cases(t, moderator, "done"); len(done.Cases) != 1 || done.Cases[0].Outcome != staff.OutcomeTakenDown || done.Cases[0].ClosedBy != "site.helper" {
		t.Fatalf("finished cases = %+v", done.Cases)
	}
	for handle, want := range map[string]string{
		"moon.reader": "report_acted", "sun.reader": "report_acted", ownerHandle: "work_taken_down",
	} {
		if got := stack.told(t, handle); got != want {
			t.Errorf("%s was told %q, want %q", handle, got, want)
		}
	}
	var leaks int
	if err := stack.pool.QueryRow(t.Context(), `
		select count(*) from notification_events where type = 'report_acted' and (work_id is not null or words ? 'reason' or words ? 'workName')
	`).Scan(&leaks); err != nil || leaks != 0 {
		t.Fatalf("%d reporter messages say what was done or to whom, %v", leaks, err)
	}
}

func TestACreatorFixesATakenDownWorkAndAsksOnce(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	work, again := "/v1/works/"+workID, "/v1/works/"+workID+"/takedown/again"
	stranger := stack.member(t, "reader@example.com", "moon.reader")
	stack.act(t, stack.owner, http.MethodPost, again, `{"note":"Fixed."}`, http.StatusConflict)
	stack.act(t, moderator, http.MethodPut, work+"/takedown", `{"reason":"Someone else's picture."}`, http.StatusNoContent)
	stack.get(t, moderator, work, http.StatusOK)
	stack.get(t, stranger, work, http.StatusNotFound)
	stack.act(t, stranger, http.MethodPost, again, `{"note":"Fixed."}`, http.StatusConflict)

	if saved := apitest.SaveDetails(t, stack.router, stack.owner, workID,
		`{"name":"Ilse, redrawn","blurb":"","isNsfw":false}`); saved.Code != http.StatusNoContent {
		t.Fatalf("editing a taken-down work = %d: %s", saved.Code, saved.Body.String())
	}
	stack.act(t, stack.owner, http.MethodPost, again, `{"note":"I drew a new one."}`, http.StatusConflict)
	if published := apitest.PublishWorkVersion(t, stack.router, stack.owner, workID, `{"notify":true}`); published.Code >= 300 {
		t.Fatalf("publishing the fix = %d: %s", published.Code, published.Body.String())
	}
	stack.act(t, stack.owner, http.MethodPost, again, `{"note":"I drew a new one."}`, http.StatusNoContent)
	stack.act(t, stack.owner, http.MethodPost, again, `{"note":"Again."}`, http.StatusConflict)

	found := stack.cases(t, moderator, "again")
	if len(found.Cases) != 1 || !found.Cases[0].Again {
		t.Fatalf("cases that ask for another look = %+v", found.Cases)
	}
	asked := apitest.DecodeResponse[staff.CaseDetails](t, stack.get(t, moderator, "/v1/staff/cases/"+found.Cases[0].ID.String(), http.StatusOK))
	if asked.Asked == nil || asked.Asked.Note != "I drew a new one." || asked.TakenDown == nil || asked.TakenDown.By != "site.helper" {
		t.Fatalf("case = %+v, want what the creator wrote and why it was taken down", asked)
	}
	stack.act(t, moderator, http.MethodPut, "/v1/staff/cases/"+found.Cases[0].ID.String()+"/cleared", `{}`, http.StatusNotFound)
	stack.act(t, moderator, http.MethodPut, work+"/takedown/final", `{"reason":"It is still theirs."}`, http.StatusNoContent)
	if saved := apitest.SaveDetails(t, stack.router, stack.owner, workID,
		`{"name":"Once more","blurb":"","isNsfw":false}`); saved.Code != http.StatusConflict {
		t.Fatalf("editing after a final no = %d, want 409", saved.Code)
	}
	stack.act(t, stack.owner, http.MethodPost, again, `{"note":"Please."}`, http.StatusConflict)
	final := apitest.DecodeResponse[staff.Takedowns](t, stack.get(t, moderator, "/v1/staff/takedowns?show=final", http.StatusOK))
	if len(final.Works) != 1 || final.Works[0].Step != page.TakedownFinal || final.Works[0].Reason != "It is still theirs." {
		t.Fatalf("final takedowns = %+v", final.Works)
	}
	stack.act(t, moderator, http.MethodDelete, work+"/takedown", ``, http.StatusNoContent)
	stack.get(t, stranger, work, http.StatusOK)
	if got := stack.told(t, ownerHandle); got != "work_taken_down work_kept_down work_restored" {
		t.Fatalf("the creator was told %q", got)
	}
}

func TestAModeratorNeitherSeesNorDecidesWhatIsAboutThem(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	workID := apitest.PublishedCharacter(t, stack.router, moderator)
	work := "/v1/works/" + workID
	stack.act(t, stack.owner, http.MethodPost, work+"/reports", `{"reason":"spam"}`, http.StatusNoContent)
	if seen := stack.cases(t, moderator, "open"); len(seen.Cases) != 0 || seen.Counts.Open != 0 {
		t.Fatalf("the moderator sees a case about themselves: %+v", seen)
	}
	id := stack.cases(t, stack.admin, "open").Cases[0].ID.String()
	stack.get(t, moderator, "/v1/staff/cases/"+id, http.StatusNotFound)
	stack.act(t, moderator, http.MethodPut, "/v1/staff/cases/"+id+"/cleared", `{}`, http.StatusForbidden)
	stack.act(t, moderator, http.MethodPut, work+"/adult", ``, http.StatusForbidden)
	stack.act(t, stack.admin, http.MethodPut, work+"/takedown", `{"reason":"Spam."}`, http.StatusNoContent)
	stack.act(t, moderator, http.MethodDelete, work+"/takedown", ``, http.StatusForbidden)
}

func TestAPassedCaseLeavesTheModeratorsAndAClearedOneSaysSo(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	reader := stack.member(t, "reader@example.com", "moon.reader")
	stack.act(t, reader, http.MethodPost, "/v1/profiles/"+ownerHandle+"/reports", `{"reason":"impersonation"}`, http.StatusNoContent)
	path := "/v1/staff/cases/" + stack.cases(t, moderator, "profiles").Cases[0].ID.String()
	stack.act(t, moderator, http.MethodPut, path+"/passed", `{"reason":"I can't tell who is first."}`, http.StatusNoContent)
	if left := stack.cases(t, moderator, "open"); len(left.Cases) != 0 {
		t.Fatalf("a passed case still waits for moderators: %+v", left.Cases)
	}
	if waits := stack.cases(t, stack.admin, "open"); len(waits.Cases) != 1 || waits.Cases[0].PassedBy != "site.helper" {
		t.Fatalf("an admin's open cases = %+v", waits.Cases)
	}
	stack.act(t, stack.admin, http.MethodPut, path+"/cleared", `{}`, http.StatusNoContent)
	if got := stack.told(t, "moon.reader"); got != "report_cleared" {
		t.Fatalf("the reporter was told %q", got)
	}
	if got := stack.told(t, ownerHandle); got != "" {
		t.Fatalf("the person reported was told %q, want nothing", got)
	}
}

func TestOnlyStaffRemoveTheAdultMarkTheySet(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	path := "/v1/works/" + workID
	adult := func(session *http.Cookie, query string) bool {
		return apitest.DecodeResponse[struct {
			IsNsfw bool `json:"isNsfw"`
		}](t, stack.get(t, session, path+query, http.StatusOK)).IsNsfw
	}
	stack.act(t, stack.owner, http.MethodPut, path+"/adult", ``, http.StatusForbidden)
	stack.act(t, moderator, http.MethodPut, path+"/adult", ``, http.StatusNoContent)
	waiting := apitest.DecodeResponse[struct {
		UnpublishedChanges string `json:"unpublishedChanges"`
	}](t, stack.get(t, stack.owner, path+"?draftedChanges=true", http.StatusOK)).UnpublishedChanges
	if waiting != "" {
		t.Fatalf("the mark left the creator with %q changes to publish", waiting)
	}
	if saved := apitest.SaveDetails(t, stack.router, stack.owner, workID,
		`{"name":"Ilse, renamed","blurb":"","isNsfw":true}`); saved.Code != http.StatusNoContent {
		t.Fatalf("edit = %d: %s", saved.Code, saved.Body.String())
	}
	if published := apitest.PublishWorkVersion(t, stack.router, stack.owner, workID, `{}`); published.Code >= 300 {
		t.Fatalf("publish = %d: %s", published.Code, published.Body.String())
	}
	if !adult(moderator, "") || !adult(stack.owner, "?draftedChanges=true") {
		t.Fatal("the creator's edit removed the mark staff set")
	}
	stack.act(t, moderator, http.MethodDelete, path+"/adult", ``, http.StatusNoContent)
	if adult(moderator, "") {
		t.Fatal("the work is still adult after staff removed the mark")
	}
	if got := stack.told(t, ownerHandle); got != "work_marked_adult work_unmarked_adult" {
		t.Fatalf("the creator was told %q", got)
	}
}

func TestStaffReadAReportedFileWithoutItsPrivatePrompts(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	const secret = "Only the owner reads this."
	started := apitest.PublishTwoPromptPreset(t, stack.router, stack.owner, uuid.New(), uuid.New(), "Everyone reads this.", secret)
	stack.get(t, stack.owner, "/v1/staff/works/"+started.ID+"/file", http.StatusForbidden)
	body := stack.get(t, moderator, "/v1/staff/works/"+started.ID+"/file", http.StatusOK).Body.String()
	if !strings.Contains(body, "Everyone reads this.") || !strings.Contains(body, "Private instructions") {
		t.Fatalf("the file leaves out what staff may read: %s", body)
	}
	if strings.Contains(body, secret) {
		t.Fatal("staff can read a private prompt")
	}
}
