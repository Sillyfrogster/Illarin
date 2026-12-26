package page_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/readerkey"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/google/uuid"
)

const browserAgent = "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0"

func TestAViewCountsOncePerReaderPerWorkPerUTCDayAndTheDaysSecretGoesWithIt(t *testing.T) {
	t.Parallel()
	router, session, pool := harness.NewConnectRouter(t)
	first := apitest.PublishedCharacter(t, router, session)
	second := apitest.PublishedCharacter(t, router, session)
	fromGateway := func(workID, reader string) {
		t.Helper()
		request := apitest.BrowserMutation(httptest.NewRequest(http.MethodPost, "/v1/works/"+workID+"/views", nil))
		request.Header.Set("User-Agent", browserAgent)
		request.RemoteAddr = "172.18.0.4:41000"
		if reader != "" {
			request.Header.Set("X-Forwarded-For", "203.0.113.50, "+reader)
		} else {
			request.RemoteAddr = ""
		}
		if viewed := apitest.Send(t, router, request); viewed.Code != http.StatusNoContent {
			t.Fatalf("view status = %d, want 204: %s", viewed.Code, viewed.Body.String())
		}
	}
	views := func(workID string) int {
		t.Helper()
		if public := apitest.FetchWorkPage(t, router, "/v1/works/"+workID).ViewCount; public != nil {
			t.Fatalf("a reader was told the work has %d views", *public)
		}
		answer := apitest.Send(t, router, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/works/"+workID, nil), session))
		var own apitest.WorkPageResponse
		if err := json.Unmarshal(answer.Body.Bytes(), &own); err != nil || own.ViewCount == nil {
			t.Fatalf("the owner was told no views: %v %s", err, answer.Body.String())
		}
		return *own.ViewCount
	}

	fromGateway(first, "198.51.100.7")
	fromGateway(first, "198.51.100.7")
	fromGateway(second, "198.51.100.7")
	fromGateway(first, "198.51.100.8")
	fromGateway(first, "")
	fromGateway(first, "")
	if got, want := views(first), 3; got != want {
		t.Fatalf("first work views = %d, want %d: two readers and the one without an address, each once", got, want)
	}
	if got := views(second); got != 1 {
		t.Fatalf("second work views = %d, want the same reader counted again on another work", got)
	}

	today := time.Now().UTC()
	pages := page.NewService(pool, apitest.WorksOver(t, pool, format.NewRegistry()))
	reader := readerkey.Reader{Address: "198.51.100.7", Agent: browserAgent}
	if err := pages.RecordView(t.Context(), uuid.MustParse(first), nil, reader, today.AddDate(0, 0, 1)); err != nil {
		t.Fatalf("record tomorrow's view: %v", err)
	}
	if got := views(first); got != 4 {
		t.Fatalf("first work views = %d, want the same reader counted again the next day", got)
	}
	var secrets, keys int
	if err := pool.QueryRow(t.Context(), `
		select (select count(*) from reader_secrets where day <= $1::date),
		       (select count(*) from reader_keys where day <= $1::date)
	`, today.Format(time.DateOnly)).Scan(&secrets, &keys); err != nil {
		t.Fatalf("count today's secret and keys: %v", err)
	}
	if secrets != 0 || keys != 0 {
		t.Fatalf("after the day rolled over, today's secret and keys = %d and %d, want none", secrets, keys)
	}

	if err := staff.NewService(apitest.WorksOver(t, pool, format.NewRegistry())).Rollup(t.Context(), today.AddDate(0, 0, 2)); err != nil {
		t.Fatalf("roll up: %v", err)
	}
	if err := pool.QueryRow(t.Context(), `select count(*) from reader_secrets`).Scan(&secrets); err != nil {
		t.Fatalf("count secrets: %v", err)
	}
	if secrets != 0 {
		t.Fatalf("secrets after a quiet day's rollup = %d, want none", secrets)
	}
}

func TestTheCreatorSeesEachFollowerOnceAndRealChangesAreCountedWithoutWhoMadeThem(t *testing.T) {
	t.Parallel()
	outbox := &apitest.VerificationOutbox{}
	router, pool, _ := harness.NewRouterWithSenderPoolAndServices(t, 1<<20, api.DefaultDeadlines(), outbox)
	creator := apitest.VerifiedSignUp(t, router, outbox, "creator@example.com", apitest.CreatorHandle)
	reader := apitest.VerifiedSignUp(t, router, outbox, "reader@example.com", "quiet.reader")
	other := apitest.VerifiedSignUp(t, router, outbox, "other@example.com", "other.reader")
	workID := apitest.PublishedCharacter(t, router, creator)
	follow := func(session *http.Cookie, method string) {
		t.Helper()
		if got := apitest.Send(t, router, apitest.Authorized(
			httptest.NewRequest(method, "/v1/works/"+workID+"/follow", nil), session)); got.Code != http.StatusOK {
			t.Fatalf("%s follow status = %d, want 200: %s", method, got.Code, got.Body.String())
		}
	}
	followers := func() *int {
		t.Helper()
		return apitest.DecodeResponse[apitest.WorkPageResponse](t, apitest.Send(t, router, apitest.Authorized(
			httptest.NewRequest(http.MethodGet, "/v1/works/"+workID, nil), creator))).FollowerCount
	}

	follow(reader, http.MethodPut)
	follow(reader, http.MethodPut)
	shelf := apitest.ConnectApp(t, router, other, "Lumiverse", "Shelf", []string{apitest.ReceivePermission, apitest.LibrarySyncPermission})
	apitest.ReportLibrary(t, router, shelf.AccessToken, "", workID)
	if count := followers(); count == nil || *count != 1 {
		t.Fatalf("followers = %v, want the reader once and nobody for the install", count)
	}

	follow(reader, http.MethodDelete)
	follow(reader, http.MethodPut)
	follow(other, http.MethodPut)
	follow(other, http.MethodDelete)
	if count := followers(); count == nil || *count != 1 {
		t.Fatalf("followers = %v, want only the reader", count)
	}
	if page := apitest.FetchWorkPage(t, router, "/v1/works/"+workID); page.FollowerCount != nil {
		t.Fatalf("reader sees follower count %d, want none", *page.FollowerCount)
	}

	works := apitest.WorksOver(t, pool, format.NewRegistry())
	if err := staff.NewService(works).Rollup(t.Context(), time.Now().UTC().AddDate(0, 0, staff.EventRetentionDays+1)); err != nil {
		t.Fatalf("roll up: %v", err)
	}
	var follows, unfollows, left int
	if err := pool.QueryRow(t.Context(), `
		select coalesce(sum(count) filter (where kind = 'follow'), 0),
		       coalesce(sum(count) filter (where kind = 'unfollow'), 0),
		       (select count(*) from events where kind in ('follow', 'unfollow'))
		  from daily_totals where work_id = $1
	`, workID).Scan(&follows, &unfollows, &left); err != nil {
		t.Fatalf("read the follow totals: %v", err)
	}
	if follows != 3 || unfollows != 2 || left != 0 {
		t.Fatalf("totals = %d follows and %d unfollows with %d events left, want 3, 2 and 0", follows, unfollows, left)
	}
}
