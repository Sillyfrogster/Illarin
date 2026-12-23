package profile_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/profile"
)

func TestStatsShowACreatorOnlyTheirOwnNumbers(t *testing.T) {
	t.Parallel()
	s := newPortfolioStack(t)
	other := s.reader(t, "other@example.com", "other.creator")
	mine := apitest.PublishedCharacter(t, s.router, s.creator)
	theirs := apitest.PublishedCharacter(t, s.router, other)
	for work, count := range map[string]int{mine: 7, theirs: 90} {
		if _, err := s.pool.Exec(t.Context(), `
			insert into daily_totals (day, kind, work_id, count)
			values (current_date - 3, 'download', $1, $2), (current_date - 3, 'send', $1, 1),
			       (current_date - 3, 'follow', $1, 2), (current_date - 3, 'view', $1, 500),
			       (current_date - 400, 'download', $1, 40)`, work, count); err != nil {
			t.Fatal(err)
		}
	}
	if got := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(t, http.MethodPut, "/v1/profiles/"+creatorHandle+"/follow", "", other)); got.Code != http.StatusOK {
		t.Fatalf("follow = %d: %s", got.Code, got.Body.String())
	}

	got := apitest.Send(t, s.router, apitest.AuthorizedJSONRequest(t, http.MethodGet, "/v1/account/stats", "", s.creator))
	if got.Code != http.StatusOK {
		t.Fatalf("stats = %d: %s", got.Code, got.Body.String())
	}
	var stats profile.CreatorStats
	if err := json.Unmarshal(got.Body.Bytes(), &stats); err != nil {
		t.Fatal(err)
	}
	downloads, workFollows, creatorFollows := 0, 0, 0
	for _, day := range stats.Days {
		downloads += day.Downloads
		if day.WorkId == nil {
			creatorFollows += day.Follows
		} else {
			workFollows += day.Follows
		}
	}
	if downloads != 8 || workFollows != 2 || creatorFollows != 1 {
		t.Errorf("downloads = %d, work follows = %d, creator follows = %d; want 8, 2 and 1", downloads, workFollows, creatorFollows)
	}
	if len(stats.Versions) != 1 || stats.Versions[0].WorkId.String() != mine {
		t.Errorf("versions = %+v, want the one published version of the creator's own work", stats.Versions)
	}
	if got := apitest.Send(t, s.router, httptest.NewRequest(http.MethodGet, "/v1/account/stats", nil)); got.Code != http.StatusUnauthorized {
		t.Errorf("signed out = %d, want 401", got.Code)
	}
}
