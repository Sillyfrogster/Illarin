package setup_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest/full"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/Sillyfrogster/Illarin/api/internal/setup"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

type stack struct {
	router   *gin.Engine
	pool     *pgxpool.Pool
	services apitest.Services
	maker    *http.Cookie
	creator  *http.Cookie
}

func newStack(t *testing.T) stack {
	t.Helper()
	outbox := &apitest.VerificationOutbox{}
	router, pool, services := full.Harness.NewRouterWithSenderPoolAndServices(t, 1<<20, api.DefaultDeadlines(), outbox)
	return stack{
		router: router, pool: pool, services: services,
		maker:   apitest.VerifiedSignUp(t, router, outbox, "maker@example.com", "maker"),
		creator: apitest.VerifiedSignUp(t, router, outbox, "creator@example.com", "creator"),
	}
}

func (s stack) call(t *testing.T, who *http.Cookie, method, path string, body any, status int) *httptest.ResponseRecorder {
	t.Helper()
	request := apitest.BrowserMutation(httptest.NewRequest(method, "/v1"+path, strings.NewReader(apitest.JSONText(t, body))))
	request.Header.Set("Content-Type", "application/json")
	if who != nil {
		request.AddCookie(who)
	}
	answer := apitest.Send(t, s.router, request)
	if answer.Code != status {
		t.Fatalf("%s %s = %d, want %d: %s", method, path, answer.Code, status, answer.Body.String())
	}
	return answer
}

func (s stack) work(t *testing.T, name string) uuid.UUID {
	t.Helper()
	id := uuid.MustParse(apitest.PublishedCharacter(t, s.router, s.creator))
	s.change(t, `with page as (select set_config('illarin.updating_page', 'on', true))
		update work_versions set name = $2 from page where work_id = $1`, id, name)
	return id
}

func (s stack) change(t *testing.T, statement string, values ...any) {
	t.Helper()
	if _, err := s.pool.Exec(t.Context(), statement, values...); err != nil {
		t.Fatal(err)
	}
}

func pageOf(name string, works ...uuid.UUID) setup.SetupPage {
	written := setup.SetupPage{Name: name, Note: "Runs on a small model."}
	for _, work := range works {
		written.Items = append(written.Items, setup.SetupPicking{Work: work, Words: "words beside " + work.String()})
	}
	return written
}

func (s stack) draft(t *testing.T, written setup.SetupPage) string {
	t.Helper()
	return apitest.DecodeResponse[setup.NewSetup](t, s.call(t, s.maker, http.MethodPost, "/setups", written, http.StatusCreated)).ID.String()
}

func (s stack) published(t *testing.T, written setup.SetupPage) string {
	t.Helper()
	id := s.draft(t, written)
	s.call(t, s.maker, http.MethodPost, "/setups/"+id+"/publish", setup.SetupPlaceRequest{Place: setup.SetupPlaceListed}, http.StatusNoContent)
	return id
}

func (s stack) read(t *testing.T, who *http.Cookie, id string) setup.Setup {
	t.Helper()
	return apitest.DecodeResponse[setup.Setup](t, s.call(t, who, http.MethodGet, "/setups/"+id, nil, http.StatusOK))
}

func (s stack) told(t *testing.T) []notify.Notification {
	t.Helper()
	if _, err := s.services.Notifications.FanOut(t.Context(), time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	return apitest.DecodeResponse[notify.NotificationList](t, s.call(t, s.creator, http.MethodGet, "/notifications", nil, http.StatusOK)).Items
}

func TestGoneWorkHiddenFromVisitors(t *testing.T) {
	t.Parallel()
	s := newStack(t)
	kept, unlisted, down, deleted := s.work(t, "Kept"), s.work(t, "Secret One"), s.work(t, "Secret Two"), s.work(t, "Secret Three")
	id := s.published(t, pageOf("Evenings", kept, unlisted, down, deleted))
	s.change(t, `update works set visibility = 'unlisted' where id = $1`, unlisted)
	s.change(t, `update works set taken_down_at = now(), taken_down_reason = 'Stolen.' where id = $1`, down)
	s.call(t, s.creator, http.MethodDelete, "/works/"+deleted.String(), nil, http.StatusNoContent)

	for _, who := range []*http.Cookie{nil, s.creator} {
		seen := s.call(t, who, http.MethodGet, "/setups/"+id, nil, http.StatusOK).Body.String() +
			s.call(t, who, http.MethodGet, "/profiles/maker/setups", nil, http.StatusOK).Body.String() +
			s.call(t, who, http.MethodGet, "/works/"+unlisted.String()+"/setups", nil, http.StatusOK).Body.String()
		for _, gone := range []uuid.UUID{unlisted, down, deleted} {
			seen += s.call(t, who, http.MethodGet, "/profiles/maker/setups?work="+gone.String(), nil, http.StatusOK).Body.String()
		}
		for _, secret := range []string{"Secret", unlisted.String(), down.String(), deleted.String()} {
			if strings.Contains(seen, secret) {
				t.Errorf("a visitor reads %q in %s", secret, seen)
			}
		}
		if found := s.read(t, who, id); len(found.Items) != 4 || found.Items[0].Shown == nil {
			t.Errorf("a visitor reads %d places", len(found.Items))
		}
	}
	if own := s.read(t, s.maker, id); own.Items[1].Called == nil || own.Items[1].Called.Name != "Secret One" {
		t.Errorf("the maker reads %+v, want the name of the work", own.Items[1])
	}
	s.change(t, `update works set visibility = 'listed' where id = $1`, unlisted)
	if back := s.read(t, nil, id).Items[1]; back.Shown == nil || back.Words == "" {
		t.Errorf("a work that came back reads %+v", back)
	}
}

func TestWorkAddedElsewhereSurvivesSave(t *testing.T) {
	t.Parallel()
	s := newStack(t)
	first, second, added := s.work(t, "First"), s.work(t, "Second"), s.work(t, "Added")
	id := s.draft(t, pageOf("Evenings", first, second))
	s.call(t, s.maker, http.MethodPost, "/setups/"+id+"/works", setup.AddToSetupRequest{Work: added}, http.StatusNoContent)
	open := setup.SaveSetupRequest{SetupPage: pageOf("Evenings", second), Removed: []uuid.UUID{first}}
	s.call(t, s.maker, http.MethodPut, "/setups/"+id, open, http.StatusNoContent)
	if held := s.read(t, s.maker, id).Items; len(held) != 2 || *held[0].Work != second || *held[1].Work != added {
		t.Errorf("the setup has %d works after the save: %+v", len(held), held)
	}
}

func TestSetupFrozenByFinalTakedown(t *testing.T) {
	t.Parallel()
	s := newStack(t)
	written := pageOf("Evenings", s.work(t, "First"), s.work(t, "Second"))
	id := s.published(t, written)
	s.change(t, `update setups set taken_down_at = now(), taken_down_reason = 'Spam.' where id = $1`, id)
	s.call(t, s.maker, http.MethodPut, "/setups/"+id, setup.SaveSetupRequest{SetupPage: written}, http.StatusNoContent)
	s.call(t, s.maker, http.MethodDelete, "/setups/"+id, nil, http.StatusConflict)
	s.change(t, `update setups set takedown_final = true where id = $1`, id)
	s.call(t, s.maker, http.MethodPut, "/setups/"+id, setup.SaveSetupRequest{SetupPage: written}, http.StatusConflict)
}

func TestOnlyMakerReachesDraftSetup(t *testing.T) {
	t.Parallel()
	s := newStack(t)
	one, two := s.work(t, "One"), s.work(t, "Two")
	id := s.draft(t, pageOf("Evenings", one, two))
	path := "/setups/" + id
	s.call(t, nil, http.MethodGet, path, nil, http.StatusNotFound)
	s.call(t, s.creator, http.MethodGet, path, nil, http.StatusNotFound)
	s.call(t, s.creator, http.MethodPut, path, pageOf("Mine now", one), http.StatusNotFound)
	s.call(t, s.creator, http.MethodPost, path+"/works", setup.AddToSetupRequest{Work: one}, http.StatusNotFound)
	s.call(t, s.creator, http.MethodPost, path+"/publish", setup.SetupPlaceRequest{Place: setup.SetupPlaceListed}, http.StatusNotFound)
	s.call(t, s.creator, http.MethodDelete, path, nil, http.StatusNotFound)
	listed := s.call(t, s.creator, http.MethodGet, "/profiles/maker/setups", nil, http.StatusOK).Body.String() +
		s.call(t, nil, http.MethodGet, "/works/"+one.String()+"/setups", nil, http.StatusOK).Body.String()
	if strings.Contains(listed, "Evenings") {
		t.Errorf("a draft is listed: %s", listed)
	}
	if own := s.read(t, s.maker, id); own.Name != "Evenings" || len(own.Items) != 2 {
		t.Errorf("the maker reads %+v", own)
	}
}

func TestSetupEditsWaitForPublish(t *testing.T) {
	t.Parallel()
	s := newStack(t)
	one, two, three := s.work(t, "One"), s.work(t, "Two"), s.work(t, "Three")
	id := s.published(t, pageOf("Evenings", one, two))
	s.call(t, s.maker, http.MethodPut, "/setups/"+id, pageOf("Mornings", three, one, two), http.StatusNoContent)
	if seen := s.read(t, nil, id); seen.Name != "Evenings" || len(seen.Items) != 2 {
		t.Fatalf("a visitor already reads %+v", seen)
	}
	if own := s.read(t, s.maker, id); !own.Waiting || own.Name != "Mornings" || *own.Items[0].Work != three {
		t.Fatalf("the maker reads %+v", own)
	}
	s.call(t, s.maker, http.MethodPost, "/setups/"+id+"/publish", setup.SetupPlaceRequest{Place: setup.SetupPlaceListed}, http.StatusNoContent)
	if seen := s.read(t, nil, id); seen.Name != "Mornings" || len(seen.Items) != 3 {
		t.Fatalf("a visitor reads %+v after publishing", seen)
	}
	s.call(t, s.maker, http.MethodPut, "/setups/"+id, pageOf("Nights", one), http.StatusNoContent)
	s.call(t, s.maker, http.MethodDelete, "/setups/"+id+"/changes", nil, http.StatusNoContent)
	if own := s.read(t, s.maker, id); own.Waiting || own.Name != "Mornings" || len(own.Items) != 3 {
		t.Fatalf("after discarding, the maker reads %+v", own)
	}
}

func TestDeletedSetupKeptThirtyDays(t *testing.T) {
	t.Parallel()
	s := newStack(t)
	id := s.published(t, pageOf("Evenings", s.work(t, "One"), s.work(t, "Two")))
	s.call(t, s.maker, http.MethodDelete, "/setups/"+id, nil, http.StatusNoContent)
	s.call(t, nil, http.MethodGet, "/setups/"+id, nil, http.StatusNotFound)
	erase := func(days int) {
		t.Helper()
		if err := s.services.Setups.EraseDeleted(t.Context(), time.Now().AddDate(0, 0, days)); err != nil {
			t.Fatal(err)
		}
	}
	erase(29)
	s.call(t, s.creator, http.MethodPost, "/setups/"+id+"/restore", nil, http.StatusNotFound)
	s.call(t, s.maker, http.MethodPost, "/setups/"+id+"/restore", nil, http.StatusNoContent)
	if seen := s.read(t, nil, id); len(seen.Items) != 2 {
		t.Fatalf("the restored setup reads %+v", seen)
	}
	s.call(t, s.maker, http.MethodDelete, "/setups/"+id, nil, http.StatusNoContent)
	erase(31)
	s.call(t, s.maker, http.MethodPost, "/setups/"+id+"/restore", nil, http.StatusNotFound)
}

func TestCreatorToldOnceAboutSetup(t *testing.T) {
	t.Parallel()
	s := newStack(t)
	one, two, three := s.work(t, "One"), s.work(t, "Two"), s.work(t, "Three")
	id := s.published(t, pageOf("Evenings", one, two))
	if told := s.told(t); len(told) != 2 || told[0].Type != notify.NotificationTypeWorkInSetup || told[0].Setup.Name != "Evenings" {
		t.Fatalf("the creator hears %+v", told)
	}
	publish := func(works ...uuid.UUID) {
		t.Helper()
		s.call(t, s.maker, http.MethodPut, "/setups/"+id, pageOf("Evenings", works...), http.StatusNoContent)
		s.call(t, s.maker, http.MethodPost, "/setups/"+id+"/publish", setup.SetupPlaceRequest{Place: setup.SetupPlaceListed}, http.StatusNoContent)
	}
	publish(one, two, three)
	publish(two, three)
	publish(one, two, three)
	if told := s.told(t); len(told) != 3 {
		t.Fatalf("the creator hears %d times about three works", len(told))
	}
	s.call(t, s.maker, http.MethodDelete, "/setups/"+id, nil, http.StatusNoContent)
	if told := s.told(t); len(told) != 0 {
		t.Fatalf("the creator still hears about a deleted setup: %+v", told)
	}
	s.call(t, s.creator, http.MethodPut, "/notifications/stopped/work_in_setup", nil, http.StatusNoContent)
	s.published(t, pageOf("Another", one, two))
	if told := s.told(t); len(told) != 0 {
		t.Fatalf("the creator hears %+v after stopping these", told)
	}
}
