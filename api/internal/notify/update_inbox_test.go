package notify_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestOnlyFollowersHearAboutAnUpdate(t *testing.T) {
	t.Parallel()
	s := newUpdateInboxStack(t)
	follower := s.reader(t, "follower@example.com", "moon.follower")
	s.follow(t, follower)
	installer := s.reader(t, "installer@example.com", "moon.installer")
	s.install(t, installer, "Reading desk")
	stopped := s.reader(t, "stopped@example.com", "moon.stopped")
	s.follow(t, stopped)
	s.stopFollowing(t, stopped)
	bystander := s.reader(t, "bystander@example.com", "moon.bystander")

	s.describe(t, "She keeps the books that remember themselves.")
	s.publishUpdate(t, `{"summary":"Rewrote her opening","versionLabel":"v2"}`)
	s.fanOut(t, time.Now())

	page := s.inbox(t, follower, "")
	if len(page.Items) != 1 {
		t.Fatalf("the follower has %d entries, want 1: %+v", len(page.Items), page.Items)
	}
	entry := page.Items[0]
	if entry.Type != "work_updated" || entry.Work == nil || entry.Work.ID != s.workID ||
		entry.Work.Name != "Ilse of the west shelf" || entry.Update == nil ||
		entry.Update.Number != 2 || entry.Update.VersionLabel != "v2" ||
		entry.Update.Summary != "Rewrote her opening" || entry.ReadAt != nil || entry.Reason != "" {
		t.Fatalf("the follower's entry = %+v", entry)
	}
	if got := s.unread(t, follower); got != 1 {
		t.Fatalf("the follower has %d unread, want 1", got)
	}
	for _, silent := range []struct {
		name    string
		session *http.Cookie
	}{{"owner", s.creator}, {"installer", installer}, {"stopped follower", stopped}, {"bystander", bystander}} {
		if page := s.inbox(t, silent.session, ""); len(page.Items) != 0 {
			t.Errorf("the %s has %d entries, want none: %+v", silent.name, len(page.Items), page.Items)
		}
	}
}

func TestAQuietUpdateOrLiveArrangementTellsNoOne(t *testing.T) {
	t.Parallel()
	s := newUpdateInboxStack(t)
	follower := s.reader(t, "follower@example.com", "moon.follower")
	s.follow(t, follower)

	s.describe(t, "A private save that nobody hears about.")
	s.fanOut(t, time.Now())
	if page := s.inbox(t, follower, ""); len(page.Items) != 0 {
		t.Fatalf("a private save reached the follower: %+v", page.Items)
	}

	s.publishUpdate(t, `{"summary":"Kept quiet","notify":false}`)
	s.fanOut(t, time.Now())
	if page := s.inbox(t, follower, ""); len(page.Items) != 0 {
		t.Fatalf("a quiet update reached the follower: %+v", page.Items)
	}

	s.resizeMessages(t)
	s.fanOut(t, time.Now())
	if page := s.inbox(t, follower, ""); len(page.Items) != 0 {
		t.Fatalf("resizing a block reached the follower: %+v", page.Items)
	}

	s.describe(t, "A change everyone should hear about.")
	s.publishUpdate(t, `{"summary":"Not on Discord, still told","discord":false}`)
	s.fanOut(t, time.Now())
	page := s.inbox(t, follower, "")
	if len(page.Items) != 1 || page.Items[0].Update == nil || page.Items[0].Update.Number != 3 ||
		page.Items[0].Update.Summary != "Not on Discord, still told" {
		t.Fatalf("an update kept off Discord gave the follower %+v, want update 3", page.Items)
	}
}

func TestAnEntryAboutATakenDownOrDeletedWorkLeavesEveryInboxButTheOwners(t *testing.T) {
	t.Parallel()
	s := newUpdateInboxStack(t)
	follower := s.reader(t, "follower@example.com", "moon.follower")
	s.follow(t, follower)
	s.describe(t, "A change everyone should hear about")
	s.publishUpdate(t, `{"summary":"A change everyone should hear about"}`)
	s.fanOut(t, time.Now())
	if page := s.inbox(t, follower, ""); len(page.Items) != 1 {
		t.Fatalf("the follower has %d entries before the takeDown, want one", len(page.Items))
	}

	s.takeDown(t, s.workID, "Copyright report under review")
	s.fanOut(t, time.Now())
	if page := s.inbox(t, follower, ""); len(page.Items) != 0 {
		t.Fatalf("a taken down work left %+v in the follower's inbox", page.Items)
	}
	if got := s.unread(t, follower); got != 0 {
		t.Fatalf("a taken down work counts %d unread for the follower, want 0", got)
	}
	owner := s.inbox(t, s.creator, "")
	if len(owner.Items) != 1 || owner.Items[0].Type != "work_taken_down" {
		t.Fatalf("the owner's inbox = %+v, want the taken down entry", owner.Items)
	}

	s.restore(t, s.workID)
	s.fanOut(t, time.Now())
	if page := s.inbox(t, follower, ""); len(page.Items) != 1 || s.unread(t, follower) != 1 {
		t.Fatalf("restoring the work left the follower %+v", page.Items)
	}

	s.deleteWork(t)
	if page := s.inbox(t, follower, ""); len(page.Items) != 0 || s.unread(t, follower) != 0 {
		t.Fatalf("a deleted work left %+v in the follower's inbox", page.Items)
	}
	s.restoreWork(t)
	if page := s.inbox(t, follower, ""); len(page.Items) != 1 || s.unread(t, follower) != 1 {
		t.Fatalf("recovering the work left the follower %+v", page.Items)
	}
}

type updateInboxStack struct {
	inboxStack
	workID string
}

func newUpdateInboxStack(t *testing.T) updateInboxStack {
	t.Helper()
	s := newInboxStack(t)
	return updateInboxStack{inboxStack: s, workID: apitest.PublishedCharacter(t, s.router, s.creator)}
}

func (s updateInboxStack) reader(t *testing.T, email, handle string) *http.Cookie {
	t.Helper()
	return apitest.VerifiedSignUp(t, s.router, s.outbox, email, handle)
}

func (s updateInboxStack) follow(t *testing.T, session *http.Cookie) {
	t.Helper()
	s.setFollow(t, session, http.MethodPut)
}

func (s updateInboxStack) stopFollowing(t *testing.T, session *http.Cookie) {
	t.Helper()
	s.setFollow(t, session, http.MethodDelete)
}

func (s updateInboxStack) setFollow(t *testing.T, session *http.Cookie, method string) {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.Authorized(httptest.NewRequest(method, "/v1/works/"+s.workID+"/follow", nil), session))
	if response.Code != http.StatusOK {
		t.Fatalf("%s follow status = %d, want 200: %s", method, response.Code, response.Body.String())
	}
}

func (s updateInboxStack) install(t *testing.T, session *http.Cookie, name string) apitest.AppCredentials {
	t.Helper()
	credentials := apitest.ConnectApp(t, s.router, session, "Lumiverse", name, []string{apitest.ReceivePermission, apitest.LibrarySyncPermission})
	apitest.DeclareFormats(t, s.router, credentials.AccessToken, []string{"test_opaque"})
	apitest.ReportLibrary(t, s.router, credentials.AccessToken, "", s.workID)
	return credentials
}

func (s updateInboxStack) deleteWork(t *testing.T) {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.BrowserRequest(
		t, http.MethodDelete, "/v1/works/"+s.workID, nil, s.creator,
	))
	if response.Code != http.StatusNoContent {
		t.Fatalf("delete status = %d, want 204: %s", response.Code, response.Body.String())
	}
}

func (s updateInboxStack) restoreWork(t *testing.T) {
	t.Helper()
	response := apitest.Send(t, s.router, apitest.BrowserRequest(
		t, http.MethodPost, "/v1/works/"+s.workID+"/restore", nil, s.creator,
	))
	if response.Code != http.StatusNoContent {
		t.Fatalf("restore status = %d, want 204: %s", response.Code, response.Body.String())
	}
}

func (s updateInboxStack) describe(t *testing.T, text string) {
	t.Helper()
	started := apitest.FetchStartedWork(t, s.router, s.creator, s.workID)
	coreBlock := apitest.BlockNamed(t, started.Blocks, "character_core")
	core := apitest.EditableBlock(coreBlock)
	core.Elements[0].Content = json.RawMessage(fmt.Sprintf(`{"text":%q}`, text))
	if got := apitest.SaveBlock(t, s.router, s.creator, s.workID, coreBlock.ID, core); got.Code != http.StatusOK {
		t.Fatalf("save the description = %d, want 200: %s", got.Code, got.Body.String())
	}
}

func (s updateInboxStack) resizeMessages(t *testing.T) {
	t.Helper()
	started := apitest.FetchStartedWork(t, s.router, s.creator, s.workID)
	arranged := make([]apitest.ArrangedBlock, 0, len(started.Blocks))
	for _, block := range started.Blocks {
		width := block.Width
		if block.Definition == "messages" {
			width = map[string]string{"full": "half", "half": "full"}[width]
		}
		arranged = append(arranged, apitest.ArrangedBlock{ID: block.ID, Hidden: block.Hidden, Width: width})
	}
	if got := apitest.ArrangeBlocks(t, s.router, s.creator, s.workID, arranged); got.Code != http.StatusOK {
		t.Fatalf("resize the messages block = %d, want 200: %s", got.Code, got.Body.String())
	}
}

func (s updateInboxStack) publishUpdate(t *testing.T, body string) {
	t.Helper()
	if got := apitest.PublishWorkVersion(t, s.router, s.creator, s.workID, body); got.Code != http.StatusOK {
		t.Fatalf("publish an update = %d, want 200: %s", got.Code, got.Body.String())
	}
}
