package staff_test

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
)

func claimOn(workID, email string) staff.RequestForm {
	return staff.RequestForm{
		About: staff.RequestAboutCopyright, Links: []string{"https://illarin.com/a/" + workID + "/a-name"},
		What: "My story, chapter one.", Name: "Mara Quill", Email: email, Address: "7 Harbor Street\nPortland",
		Phone: "+1 207 555 0177", Faith: true, Truth: true, Signed: "mara  quill",
	}
}

func pictureOf(workID, email string) staff.RequestForm {
	return staff.RequestForm{
		About: staff.RequestAboutPicture, Links: []string{"illarin.com/a/" + workID},
		Email: email, Faith: true, Signed: "Nora Whitfield",
	}
}

func (s restrictedStack) send(t *testing.T, form staff.RequestForm, from string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/v1/takedowns", strings.NewReader(apitest.JSONText(t, form)))
	request.Header.Set("Content-Type", "application/json")
	request.RemoteAddr = from + ":4000"
	return apitest.Send(t, s.router, apitest.BrowserMutation(request))
}

func (s restrictedStack) ask(t *testing.T, form staff.RequestForm) staff.SentRequest {
	t.Helper()
	sent := s.send(t, form, "198.51.100.7")
	if sent.Code != http.StatusCreated {
		t.Fatalf("sending a request = %d: %s", sent.Code, sent.Body.String())
	}
	return apitest.DecodeResponse[staff.SentRequest](t, sent)
}

func (s restrictedStack) own(t *testing.T, sent staff.SentRequest, method, part string, body any, status int) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(method, fmt.Sprintf("/v1/takedowns/%d%s", sent.Number, part), strings.NewReader(apitest.JSONText(t, body)))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Takedown-Key", sent.Key)
	answer := apitest.Send(t, s.router, apitest.BrowserMutation(request))
	if answer.Code != status {
		t.Fatalf("%s %s = %d, want %d: %s", method, request.URL.Path, answer.Code, status, answer.Body.String())
	}
	return answer
}

func (s restrictedStack) opened(t *testing.T, sent staff.SentRequest) staff.TakedownRequest {
	t.Helper()
	return apitest.DecodeResponse[staff.TakedownRequest](t, s.own(t, sent, http.MethodGet, "", nil, http.StatusOK))
}

func (s restrictedStack) decide(t *testing.T, session *http.Cookie, number int, part string, body any, status int) {
	t.Helper()
	s.act(t, session, http.MethodPut, fmt.Sprintf("/v1/staff/requests/%d/%s", number, part), apitest.JSONText(t, body), status)
}

func (s restrictedStack) takeDown(t *testing.T, session *http.Cookie, sent staff.SentRequest) {
	t.Helper()
	links := []string{}
	for _, place := range s.opened(t, sent).Places {
		links = append(links, place.Link)
	}
	s.decide(t, session, sent.Number, "down", staff.TakeDownRequest{Links: links}, http.StatusNoContent)
}

func (s restrictedStack) dispute(t *testing.T, workID string, number, status int) {
	t.Helper()
	s.act(t, s.owner, http.MethodPost, "/v1/works/"+workID+"/claim/dispute", apitest.JSONText(t, staff.DisputeForm{
		Request: number, Name: "Jo Maker", Address: "240 Pine Street", Phone: "+1 608 555 0129",
		Mistake: true, Court: true, Signed: "Jo Maker",
	}), status)
}

func (s restrictedStack) claim(t *testing.T, workID string) staff.Claim {
	t.Helper()
	return apitest.DecodeResponse[staff.Claim](t, s.get(t, s.owner, "/v1/works/"+workID+"/claim", http.StatusOK))
}

func (s restrictedStack) sentRequests(t *testing.T, session *http.Cookie) []staff.StaffRequest {
	t.Helper()
	return apitest.DecodeResponse[staff.StaffRequests](t, s.get(t, session, "/v1/staff/requests", http.StatusOK)).Requests
}

func (s restrictedStack) bringBack(t *testing.T, days int) {
	t.Helper()
	if err := s.staff.BringBack(t.Context(), time.Now().AddDate(0, 0, days)); err != nil {
		t.Fatal(err)
	}
}

func (s restrictedStack) isUp(t *testing.T, workID string) bool {
	t.Helper()
	return apitest.Send(t, s.router, httptest.NewRequest(http.MethodGet, "/v1/works/"+workID, nil)).Code == http.StatusOK
}

func TestDisputedWorkComesBack(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	sent := stack.ask(t, claimOn(workID, "mara@quill.example"))

	stack.decide(t, moderator, sent.Number, "asked", staff.DecisionRequest{Reason: "Which part?"}, http.StatusNoContent)
	stack.decide(t, moderator, sent.Number, "down", staff.TakeDownRequest{Links: []string{"/a/" + workID}}, http.StatusNotFound)
	if seen := stack.opened(t, sent); seen.Asked == nil || seen.Asked.Note != "Which part?" || seen.Asked.By != "" {
		t.Fatalf("the sender reads %+v, want the note without who wrote it", seen.Asked)
	}
	stack.own(t, sent, http.MethodPost, "/answer", staff.AnswerRequest{Words: "The greeting."}, http.StatusNoContent)
	stack.takeDown(t, moderator, sent)
	if stack.isUp(t, workID) {
		t.Fatal("the work is still up")
	}
	claim := stack.claim(t, workID)
	if claim.Claimant != "Mara Quill" || claim.Count != 1 || claim.State != staff.PlaceStateDown {
		t.Fatalf("claim = %+v", claim)
	}

	stack.dispute(t, workID, sent.Number, http.StatusNoContent)
	stack.dispute(t, workID, sent.Number, http.StatusConflict)
	stack.act(t, stack.owner, http.MethodPost, "/v1/works/"+workID+"/takedown/again", `{"note":"Fixed."}`, http.StatusConflict)
	if seen := stack.opened(t, sent).Places[0]; seen.Dispute == nil || seen.Dispute.Address != "240 Pine Street" {
		t.Fatalf("the claimant reads %+v, want the dispute's address", seen.Dispute)
	}
	stack.bringBack(t, 13)
	if stack.isUp(t, workID) {
		t.Fatal("the work came back before its 14 days were over")
	}
	stack.bringBack(t, 15)
	if !stack.isUp(t, workID) {
		t.Fatal("the work did not come back")
	}
	var counted int
	if err := stack.pool.QueryRow(t.Context(), `select count(*) from upheld_claims`).Scan(&counted); err != nil || counted != 0 {
		t.Fatalf("%d claims still count, %v", counted, err)
	}
	if err := stack.staff.SendLetters(t.Context()); err != nil {
		t.Fatal(err)
	}
	if told := strings.Count(strings.Join(stack.outbox.Notices, "\n"), "mara@quill.example: "); told != 5 {
		t.Fatalf("the claimant got %d emails, want 5: %v", told, stack.outbox.Notices)
	}
}

func TestCourtCaseKeepsWorkDown(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	sent := stack.ask(t, claimOn(workID, "mara@quill.example"))
	stack.takeDown(t, stack.admin, sent)
	stack.dispute(t, workID, sent.Number, http.StatusNoContent)
	link := stack.opened(t, sent).Places[0].Link
	filed := staff.CourtRequest{Link: link, Name: "District of Maine", Number: "2:26-cv-00418"}

	stack.own(t, sent, http.MethodPost, "/court", filed, http.StatusNoContent)
	stack.bringBack(t, 15)
	stack.decide(t, stack.admin, sent.Number, "court", staff.CourtDecision{Link: link}, http.StatusNoContent)
	stack.own(t, sent, http.MethodPost, "/court", filed, http.StatusNoContent)
	stack.decide(t, stack.admin, sent.Number, "court", staff.CourtDecision{Link: link, Found: true}, http.StatusNoContent)
	stack.bringBack(t, 15)
	if stack.isUp(t, workID) || stack.claim(t, workID).State != staff.PlaceStateFinal {
		t.Fatal("the work came back during a court case")
	}
}

func TestSecondClaimKeepsWorkDown(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	first := stack.ask(t, claimOn(workID, "mara@quill.example"))
	stack.takeDown(t, stack.admin, first)
	second := stack.ask(t, claimOn(workID, "dana@whitlock.example"))
	stack.takeDown(t, stack.admin, second)
	stack.dispute(t, workID, second.Number, http.StatusNoContent)
	stack.bringBack(t, 15)
	if stack.isUp(t, workID) {
		t.Fatal("the work came back while another claim stands")
	}
	stack.dispute(t, workID, first.Number, http.StatusNoContent)
	stack.bringBack(t, 15)
	if !stack.isUp(t, workID) {
		t.Fatal("the work did not come back after both disputes")
	}
}

func TestOldPictureRequestKeepsWorkDown(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	claim := stack.ask(t, claimOn(workID, "mara@quill.example"))
	stack.takeDown(t, stack.admin, claim)
	stack.takeDown(t, stack.admin, stack.ask(t, pictureOf(workID, "nora@whitfield.example")))
	stack.dispute(t, workID, claim.Number, http.StatusNoContent)
	for _, days := range []int{370, 400, 800} {
		if err := stack.staff.Rollup(t.Context(), time.Now().AddDate(0, 0, days)); err != nil {
			t.Fatal(err)
		}
		stack.bringBack(t, days)
		if stack.isUp(t, workID) {
			t.Fatalf("the work with the picture came back after %d days", days)
		}
	}
	stack.own(t, claim, http.MethodGet, "", nil, http.StatusNotFound)
}

func TestDisputeCannotUndoStaffTakedown(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	sent := stack.ask(t, claimOn(workID, "mara@quill.example"))
	stack.act(t, stack.admin, http.MethodPut, "/v1/works/"+workID+"/takedown", `{"reason":"It steals keys."}`, http.StatusNoContent)
	stack.takeDown(t, stack.admin, sent)
	stack.dispute(t, workID, sent.Number, http.StatusNotFound)
}

func TestRequestHiddenFromItsModerator(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	moderator := stack.moderator(t)
	mine := stack.ask(t, claimOn(apitest.PublishedCharacter(t, stack.router, moderator), "mara@quill.example"))
	profile := pictureOf("", "nora@whitfield.example")
	profile.Links = []string{"https://illarin.com/@site.helper"}
	stack.ask(t, profile)
	other := stack.ask(t, claimOn(apitest.PublishedCharacter(t, stack.router, stack.owner), "mara@quill.example"))

	if seen := stack.sentRequests(t, moderator); len(seen) != 1 || seen[0].Number != other.Number {
		t.Fatalf("the moderator sees %+v, want only request %d", seen, other.Number)
	}
	if seen := stack.sentRequests(t, stack.admin); len(seen) != 3 {
		t.Fatalf("an admin sees %d requests, want 3", len(seen))
	}
	stack.decide(t, moderator, mine.Number, "refused", staff.RefuseRequest{Reason: "No."}, http.StatusNotFound)
	stack.decide(t, moderator, other.Number, "refused", staff.RefuseRequest{Reason: "No.", Others: true}, http.StatusNoContent)
	if stack.opened(t, mine).Settled != nil {
		t.Fatal("the moderator refused a request about themselves with the sender's others")
	}
	stack.decide(t, stack.admin, mine.Number, "refused", staff.RefuseRequest{Reason: "Not a copy."}, http.StatusNoContent)
	if record := stack.get(t, moderator, "/v1/staff/record", http.StatusOK).Body.String(); strings.Contains(record, "Not a copy.") {
		t.Fatal("the record tells the moderator about a request that names them")
	}
}

func TestUploaderNotToldWhoAsked(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	stack.takeDown(t, stack.admin, stack.ask(t, pictureOf(workID, "nora@whitfield.example")))
	stack.get(t, stack.owner, "/v1/works/"+workID+"/claim", http.StatusNotFound)
	page := stack.get(t, stack.owner, "/v1/works/"+workID, http.StatusOK).Body.String()
	var words string
	if err := stack.pool.QueryRow(t.Context(), `select string_agg(words::text, '') from notification_events`).Scan(&words); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(strings.ToLower(page+words), "nora") {
		t.Fatalf("the uploader can read who asked: %s", words)
	}
}

func TestPictureCopiesComeDown(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	named, copied, removed := apitest.PublishedCharacter(t, stack.router, stack.owner),
		apitest.PublishedCharacter(t, stack.router, stack.owner), apitest.PublishedCharacter(t, stack.router, stack.owner)
	stack.act(t, stack.admin, http.MethodPut, "/v1/works/"+removed+"/takedown", `{"reason":"Spam."}`, http.StatusNoContent)
	sent := stack.ask(t, pictureOf(named, "nora@whitfield.example"))
	links := []string{stack.opened(t, sent).Places[0].Link}
	for _, id := range []string{copied, removed} {
		links = append(links, "https://illarin.com/a/"+id)
	}
	stack.decide(t, stack.admin, sent.Number, "down", staff.TakeDownRequest{Links: links}, http.StatusNoContent)
	if stack.isUp(t, copied) {
		t.Fatal("a copy of the picture is still up")
	}
	for _, place := range stack.opened(t, sent).Places {
		if place.State != staff.PlaceStateDown {
			t.Errorf("%s is %s, want down", place.Link, place.State)
		}
	}
}

func TestRequestNeedsItsKey(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	first, second := stack.ask(t, claimOn(workID, "a@example.com")), stack.ask(t, claimOn(workID, "b@example.com"))
	for _, key := range []string{"", second.Key, first.Key + "a"} {
		wrong := staff.SentRequest{Number: first.Number, Key: key}
		stack.own(t, wrong, http.MethodGet, "", nil, http.StatusNotFound)
		stack.own(t, wrong, http.MethodDelete, "", nil, http.StatusNotFound)
	}
	stack.own(t, first, http.MethodDelete, "", nil, http.StatusNoContent)
	stack.decide(t, stack.admin, first.Number, "refused", staff.RefuseRequest{Reason: "No."}, http.StatusNotFound)
}

func TestIncompleteRequestsRefused(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	for field, spoil := range map[string]func(*staff.RequestForm){
		"places":   func(form *staff.RequestForm) { form.Links = []string{"https://example.com/a/" + workID} },
		"what":     func(form *staff.RequestForm) { form.What = " " },
		"whatLink": func(form *staff.RequestForm) { form.WhatLink = "javascript:alert(1)" },
		"email":    func(form *staff.RequestForm) { form.Email = "Mara <mara@quill.example>" },
		"address":  func(form *staff.RequestForm) { form.Address = "" },
		"truth":    func(form *staff.RequestForm) { form.Truth = false },
		"signed":   func(form *staff.RequestForm) { form.Signed = "Someone Else" },
	} {
		form := claimOn(workID, "mara@quill.example")
		spoil(&form)
		answer := stack.send(t, form, "198.51.100.7")
		if answer.Code != http.StatusBadRequest || !strings.Contains(answer.Body.String(), `"field":"`+field+`"`) {
			t.Errorf("a request with a bad %s = %d %s", field, answer.Code, answer.Body.String())
		}
	}
}

func TestTooManyRequestsRefused(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	for try := range 11 {
		want := http.StatusCreated
		if try == 10 {
			want = http.StatusTooManyRequests
		}
		if sent := stack.send(t, claimOn(workID, "One@example.com"), fmt.Sprintf("198.51.100.%d", try+1)); sent.Code != want {
			t.Fatalf("request %d from one email address = %d, want %d", try+1, sent.Code, want)
		}
	}
	for try := range 21 {
		want := http.StatusCreated
		if try == 20 {
			want = http.StatusTooManyRequests
		}
		if sent := stack.send(t, claimOn(workID, fmt.Sprintf("n%d@example.com", try)), "203.0.113.9"); sent.Code != want {
			t.Fatalf("request %d from one connection = %d, want %d", try+1, sent.Code, want)
		}
	}
}

func TestThirdClaimReachesAdmins(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	for range 3 {
		if open := stack.cases(t, stack.admin, "profiles").Cases; len(open) != 0 {
			t.Fatalf("admins were told too early: %+v", open)
		}
		workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
		stack.takeDown(t, stack.admin, stack.ask(t, claimOn(workID, "mara@quill.example")))
	}
	if open := stack.cases(t, stack.admin, "profiles").Cases; len(open) != 1 || open[0].Handle != ownerHandle || open[0].PassedBy != "site.admin" {
		t.Fatalf("open profile cases = %+v, want the creator's", open)
	}
}

func TestSettledReportsAreForgotten(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	reader := stack.member(t, "reader@example.com", "moon.reader")
	workID := apitest.PublishedCharacter(t, stack.router, stack.owner)
	disputed := stack.ask(t, claimOn(workID, "mara@quill.example"))
	stack.takeDown(t, stack.admin, disputed)
	stack.dispute(t, workID, disputed.Number, http.StatusNoContent)
	waiting := stack.ask(t, claimOn(apitest.PublishedCharacter(t, stack.router, stack.owner), "mara@quill.example"))
	kept := apitest.PublishedCharacter(t, stack.router, stack.owner)
	settled := stack.ask(t, claimOn(kept, "mara@quill.example"))
	stack.takeDown(t, stack.admin, settled)
	profile := "/v1/profiles/" + ownerHandle + "/reports"
	stack.act(t, reader, http.MethodPost, profile, `{"reason":"spam"}`, http.StatusNoContent)
	id := stack.cases(t, stack.admin, "open").Cases[0].ID.String()
	stack.act(t, stack.admin, http.MethodPut, "/v1/staff/cases/"+id+"/cleared", `{}`, http.StatusNoContent)

	for _, one := range []struct {
		days int
		left [3]int
	}{{360, [3]int{1, 3, 2}}, {370, [3]int{0, 2, 2}}} {
		if err := stack.staff.Rollup(t.Context(), time.Now().AddDate(0, 0, one.days)); err != nil {
			t.Fatal(err)
		}
		var left [3]int
		if err := stack.pool.QueryRow(t.Context(), `
			select (select count(*) from cases), (select count(*) from takedown_requests), (select count(*) from upheld_claims)
		`).Scan(&left[0], &left[1], &left[2]); err != nil {
			t.Fatal(err)
		}
		if left != one.left {
			t.Fatalf("after %d days, cases, requests and claims = %v, want %v", one.days, left, one.left)
		}
	}
	stack.own(t, settled, http.MethodGet, "", nil, http.StatusNotFound)
	stack.own(t, waiting, http.MethodGet, "", nil, http.StatusOK)
}
