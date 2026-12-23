package page_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
)

func TestRecentOrdersWorksByFirstPublication(t *testing.T) {
	t.Parallel()
	router, session, _ := harness.NewConnectRouter(t)
	drafted := apitest.StartCharacter(t, router, session)
	apitest.WriteCharacterFloor(t, router, session, drafted)
	older := apitest.PublishedCharacter(t, router, session)
	if published := apitest.PublishWork(t, router, session, drafted.ID); published.Code != http.StatusOK {
		t.Fatalf("publish the draft status = %d, want 200: %s", published.Code, published.Body.String())
	}
	started := apitest.FetchStartedWork(t, router, session, older)
	coreBlock := apitest.BlockNamed(t, started.Blocks, "character_core")
	core := apitest.EditableBlock(coreBlock)
	core.Elements[0].Content = json.RawMessage(`{"text":"A second telling."}`)
	if saved := apitest.SaveBlock(t, router, session, older, coreBlock.ID, core); saved.Code != http.StatusOK {
		t.Fatalf("save status = %d, want 200: %s", saved.Code, saved.Body.String())
	}
	if updated := apitest.PublishWorkVersion(t, router, session, older, `{"summary":"A second telling"}`); updated.Code != http.StatusOK {
		t.Fatalf("publish version 2 status = %d, want 200: %s", updated.Code, updated.Body.String())
	}

	assertOrder(t, apitest.ListItems(t, router, "/v1/works?sort=recent"), drafted.ID, older)
}

func TestMostDownloadedRanksTheLast30DaysOfPublicWorksAndPagesFromOneRanking(t *testing.T) {
	t.Parallel()
	router, session, pool := harness.NewConnectRouter(t)
	first := apitest.PublishedCharacter(t, router, session)
	second := apitest.PublishedCharacter(t, router, session)
	third := apitest.PublishedCharacter(t, router, session)
	fourth := apitest.PublishedCharacter(t, router, session)
	unlisted := apitest.PublishedCharacter(t, router, session)
	if got := apitest.Send(t, router, apitest.AuthorizedJSONRequest(
		t, http.MethodPut, "/v1/works/"+unlisted+"/visibility", `{"visibility":"unlisted"}`, session)); got.Code != http.StatusNoContent {
		t.Fatalf("unlist status = %d, want 204: %s", got.Code, got.Body.String())
	}

	downloads := 0
	download := func(workID string, session *http.Cookie) {
		t.Helper()
		downloads++
		request := httptest.NewRequest(http.MethodGet, "/download/"+workID+"/test_opaque", nil)
		request.RemoteAddr = "198.51.100." + strconv.Itoa(downloads) + ":41000"
		if session != nil {
			request = apitest.Authorized(request, session)
		}
		if got := apitest.Send(t, router, request); got.Code != http.StatusOK {
			t.Fatalf("download status = %d, want 200: %s", got.Code, got.Body.String())
		}
	}
	for _, workID := range []string{first, first, second, third, unlisted, unlisted, unlisted} {
		download(workID, nil)
	}
	download(fourth, session)
	if _, err := pool.Exec(t.Context(), `
		insert into daily_totals (day, kind, work_id, count)
		values ((now() at time zone 'utc')::date - 40, 'download', $1, 3)
	`, second); err != nil {
		t.Fatalf("insert activity from 40 days ago: %v", err)
	}
	rollUp := func(daysAhead int) {
		t.Helper()
		works := apitest.WorksOver(t, pool, format.NewRegistry())
		if err := staff.NewService(works).Rollup(t.Context(), time.Now().UTC().AddDate(0, 0, daysAhead)); err != nil {
			t.Fatalf("roll up: %v", err)
		}
	}
	rollUp(1)

	ranked := apitest.ListPage(t, router, "/v1/works?sort=downloads&limit=2")
	assertOrder(t, ranked.Items, first, third)
	if ranked.NextCursor == nil || ranked.NextCursor.RankedOn == "" {
		t.Fatalf("first page cursor = %+v, want one naming its ranking day", ranked.NextCursor)
	}
	for range 5 {
		download(fourth, nil)
	}
	rollUp(2)

	rest := apitest.ListItems(t, router, "/v1/works?sort=downloads&limit=2&before="+
		url.QueryEscape(ranked.NextCursor.Before.Format(time.RFC3339Nano))+
		"&beforeId="+ranked.NextCursor.BeforeID+"&beforeCount="+strconv.Itoa(ranked.NextCursor.BeforeCount)+
		"&rankedOn="+ranked.NextCursor.RankedOn)
	assertOrder(t, rest, second, fourth)
	if rest[0].DownloadCount != 4 || rest[1].DownloadCount != 5 {
		t.Errorf("card counts = %d and %d downloads, want the lifetime 4 and the current 5",
			rest[0].DownloadCount, rest[1].DownloadCount)
	}

	assertOrder(t, apitest.ListItems(t, router, "/v1/works?sort=downloads"), fourth, first, third, second)
}

func assertOrder(t *testing.T, items []apitest.ListedWork, want ...string) {
	t.Helper()
	got := make([]string, 0, len(items))
	for _, item := range items {
		got = append(got, item.ID)
	}
	if !slices.Equal(got, want) {
		t.Fatalf("listed %v, want %v", got, want)
	}
}
