package limit_test

import (
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest/full"
	"github.com/Sillyfrogster/Illarin/api/internal/limit"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/google/uuid"
)

func TestAnAccountThatKeepsGoingOverALimitWaitsLongerAndShowsUpForStaff(t *testing.T) {
	t.Parallel()
	outbox := &apitest.VerificationOutbox{}
	router, pool := full.Harness.NewRouterWithSenderAndPool(t, 1<<20, api.DefaultDeadlines(), outbox)
	busy := apitest.VerifiedSignUp(t, router, outbox, "busy@example.com", "busy.person")
	calm := apitest.VerifiedSignUp(t, router, outbox, "calm@example.com", "calm.person")
	admin := apitest.VerifiedSignUp(t, router, outbox, "admin@example.com", "site.admin")
	apitest.SetRole(t, pool, "site.admin", "admin")
	follow := func(session *http.Cookie) (int, string) {
		t.Helper()
		response := apitest.Send(t, router, apitest.AuthorizedJSONRequest(
			t, http.MethodPut, "/v1/profiles/site.admin/follow", "", session))
		return response.Code, response.Header().Get("Retry-After") + " " + response.Body.String()
	}
	for try := range limit.Follows.Most {
		if code, said := follow(busy); code >= 300 {
			t.Fatalf("follow %d = %d %s", try+1, code, said)
		}
	}
	if code, said := follow(busy); code != http.StatusTooManyRequests || !strings.Contains(said, "Try again in 60 minutes.") {
		t.Fatalf("one follow too many = %d %s", code, said)
	}
	if refused := apitest.Send(t, router, apitest.AuthorizedJSONRequest(
		t, http.MethodPut, "/v1/account/profile", `{"displayName":"Busy","bio":"","links":[]}`, busy)); refused.Code >= 300 {
		t.Fatalf("saving a profile was stopped by the follow limit: %d", refused.Code)
	}
	if _, err := pool.Exec(t.Context(), `delete from creator_follows`); err != nil {
		t.Fatal(err)
	}
	follow(busy)
	var followed int
	if err := pool.QueryRow(t.Context(), `select count(*) from creator_follows`).Scan(&followed); err != nil || followed != 0 {
		t.Fatalf("a refused follow still counted: %d %v", followed, err)
	}
	if code, _ := follow(calm); code >= 300 {
		t.Fatalf("someone else was stopped too: %d", code)
	}

	limits := limit.NewService(pool, apitest.ProofKey)
	var id uuid.UUID
	if err := pool.QueryRow(t.Context(), `select id from users where username = 'busy.person'`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	again := func() time.Duration {
		t.Helper()
		if _, err := pool.Exec(t.Context(), `update limit_waits set until = now() - interval '1 minute'`); err != nil {
			t.Fatal(err)
		}
		var reached *limit.Reached
		if err := limits.TakeFor(t.Context(), id, limit.Follows); !errors.As(err, &reached) {
			t.Fatalf("over the limit again = %v", err)
		}
		return reached.After.Round(time.Minute)
	}
	if second, third := again(), again(); second != 2*time.Hour || third != 4*time.Hour {
		t.Fatalf("waits = %s then %s, want 2h then 4h", second, third)
	}
	people := apitest.DecodeResponse[staff.People](t, apitest.Send(t, router,
		apitest.AuthorizedJSONRequest(t, http.MethodGet, "/v1/staff/people?show=limited", "", admin)))
	if people.Limited != 1 || len(people.People) != 1 || people.People[0].Handle != "busy.person" ||
		people.People[0].Limits[0] != (staff.LimitHit{Action: "follows", Times: 3}) {
		t.Fatalf("staff see %+v", people)
	}

	if err := limits.Clean(t.Context(), time.Now().Add(29*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if code, said := follow(busy); code >= 300 {
		t.Fatalf("after a quiet day = %d %s", code, said)
	}
}
