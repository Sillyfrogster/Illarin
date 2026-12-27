package support

import (
	"context"
	"crypto/hmac"
	"crypto/md5"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/secrets"
	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

type listed struct{ status, cadence, next, events string }

type fakePatreon struct {
	members map[string]listed
	down    bool
	access  string
	renewed int
}

func (f *fakePatreon) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch {
	case f.down:
		w.WriteHeader(http.StatusServiceUnavailable)
	case r.URL.Path == "/api/oauth2/token":
		f.renewed++
		f.access = fmt.Sprint("access-", f.renewed)
		fmt.Fprintf(w, `{"access_token":%q,"refresh_token":"next","expires_in":2678400}`, f.access)
	case r.Header.Get("Authorization") != "Bearer "+f.access:
		w.WriteHeader(http.StatusUnauthorized)
	case strings.HasSuffix(r.URL.Path, "/identity"):
		fmt.Fprint(w, `{"data":{"id":"payer","type":"user"}}`)
	default:
		data, included := []any{}, []any{}
		for name, one := range f.members {
			refs := []any{}
			for at, event := range split(one.events) {
				ref := map[string]any{"id": fmt.Sprint(name, at), "type": "pledge-event"}
				refs = append(refs, ref)
				attributes := map[string]any{"type": event[0], "date": event[1] + "T09:00:00.000+00:00", "currency_code": "USD", "tier_id": "tier"}
				if len(event) > 4 {
					attributes["currency_code"], attributes["tier_id"] = event[4], nil
				}
				if len(event) > 5 {
					attributes["tier_id"] = event[5]
				}
				attributes["amount_cents"] = json.Number(event[2])
				attributes["payment_status"], attributes["pledge_payment_status"] = strings.ReplaceAll(event[3], "_", " "), nil
				if event[0] == "pledge_start" {
					attributes["payment_status"], attributes["pledge_payment_status"] = nil, event[3]
				}
				included = append(included, map[string]any{"id": ref["id"], "type": "pledge-event", "attributes": attributes})
			}
			data = append(data, map[string]any{
				"type": "member", "id": "member-" + name,
				"attributes": map[string]any{"patron_status": one.status, "pledge_cadence": one.cadence, "next_charge_date": nextCharge(one.next)},
				"relationships": map[string]any{
					"user":           map[string]any{"data": map[string]any{"id": name, "type": "user"}},
					"pledge_history": map[string]any{"data": refs},
				},
			})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"data": data, "included": included})
	}
}

func nextCharge(day string) any {
	if day == "" {
		return nil
	}
	return day + "T09:00:00.000+00:00"
}

func readingPatreon(t *testing.T, today string) (*Service, *fakePatreon, *pgxpool.Pool) {
	t.Helper()
	pool := testdb.Connect(t)
	sealing, err := secrets.NewKey(make([]byte, secrets.KeyBytes))
	if err != nil {
		t.Fatal(err)
	}
	patreon := &fakePatreon{access: "first", members: map[string]listed{}}
	server := httptest.NewServer(patreon)
	t.Cleanup(server.Close)
	service := NewService(pool, PatreonSettings{ClientID: "id", ClientSecret: "secret", NoticeSecret: "notices", Address: server.URL, Sealing: sealing})
	service.now = func() time.Time { return on(t, today) }
	if err := service.keepPage(t.Context(), "campaign", patreonTokens{Access: "first", Refresh: "next", Seconds: 2678400}); err != nil {
		t.Fatal(err)
	}
	return service, patreon, pool
}

func on(t *testing.T, day string) time.Time {
	t.Helper()
	found, err := time.Parse(time.DateOnly, day)
	if err != nil {
		t.Fatal(err)
	}
	return found.Add(12 * time.Hour)
}

func held(t *testing.T, pool *pgxpool.Pool, account uuid.UUID, today string) string {
	t.Helper()
	var months int
	var paid bool
	if err := pool.QueryRow(t.Context(), `
		select coalesce(max(months), 0), coalesce(bool_or(paid), false) from support_on($2::text::date) where user_id = $1
	`, account, today).Scan(&months, &paid); err != nil {
		t.Fatal(err)
	}
	return fmt.Sprint(months, " ", paid)
}

// events read "type day cents status currency tier"
func TestPatreonPaymentsBecomeMonths(t *testing.T) {
	t.Parallel()
	const started = "pledge_start 2026-05-10 300 valid; "
	const failed = started + "subscription 2026-06-10 300 Declined; subscription 2026-06-13 300 Declined"
	for _, one := range []struct{ name, status, cadence, next, events, today, want string }{
		{"juno", "active_patron", "1", "", "pledge_start 2026-02-10 300 valid; subscription 2026-03-10 300 Paid; subscription 2026-04-10 300 Paid; subscription 2026-05-10 300 Paid; subscription 2026-06-10 300 Paid", "2026-06-15", "5 true"},
		{"wren.day.seven", "declined_patron", "1", "", failed, "2026-06-16", "1 true"},
		{"wren.day.eight", "declined_patron", "1", "", failed, "2026-06-17", "1 false"},
		{"wren.pays", "active_patron", "1", "", failed + "; subscription 2026-06-19 300 Paid", "2026-06-19", "2 true"},
		{"wren.late.into.july", "active_patron", "1", "", "pledge_start 2026-05-28 300 valid; subscription 2026-06-28 300 Declined; subscription 2026-07-03 300 Paid; subscription 2026-07-28 300 Paid", "2026-07-29", "3 true"},
		{"renewal.not.here.yet", "active_patron", "1", "", started, "2026-06-12", "1 true"},
		{"canceled", "former_patron", "1", "", started + "pledge_delete 2026-05-20 300 valid", "2026-06-12", "1 false"},
		{"sable", "active_patron", "1", "", "pledge_start 2025-01-10 300 valid; subscription 2025-02-10 300 Paid; pledge_delete 2025-03-01 0 valid; pledge_start 2026-06-10 300 valid", "2026-06-15", "3 true"},
		{"fern", "active_patron", "12", "", "subscription 2026-05-10 3600 Paid", "2026-06-15", "2 true"},
		{"switches.to.yearly", "active_patron", "12", "2026-06-10", started, "2026-05-15", "1 true"},
		{"yearly.below.price", "active_patron", "12", "2027-05-10", "subscription 2026-05-10 2400 Paid", "2026-06-15", "0 false"},
		{"tier.in.euros", "active_patron", "1", "", "pledge_start 2026-06-10 280 valid EUR tier", "2026-06-15", "1 true"},
		{"own.amount.in.euros", "active_patron", "1", "", "pledge_start 2026-06-10 100 valid EUR", "2026-06-15", "0 false"},
		{"failed.sign.up.between", "active_patron", "1", "", "pledge_start 2026-05-01 300 valid; pledge_delete 2026-05-20 300 valid; pledge_start 2026-05-25 300 declined; pledge_delete 2026-05-26 300 Declined; pledge_start 2026-06-10 300 valid", "2026-07-05", "2 true"},
		{"fails.two.months", "active_patron", "1", "", started + "subscription 2026-06-10 300 Declined; subscription 2026-07-10 300 Declined; subscription 2026-07-11 300 Paid", "2026-08-01", "2 true"},
		{"linden", "active_patron", "1", "", "pledge_start 2026-06-10 1000 valid", "2026-06-15", "1 true"},
		{"pays.less", "active_patron", "1", "", "pledge_start 2026-06-10 200 valid", "2026-06-15", "0 false"},
		{"ivy", "active_patron", "1", "", "subscription 2026-06-02 300 Paid; subscription 2026-06-10 300 Paid", "2026-06-15", "1 true"},
		{"free.trial", "active_patron", "1", "", "subscription 2026-06-10 300 Free_Trial", "2026-06-15", "0 false"},
		{"free.member", "", "", "", "pledge_start 2026-06-10 0 valid", "2026-06-15", "0 false"},
	} {
		t.Run(one.name, func(t *testing.T) {
			t.Parallel()
			service, patreon, pool := readingPatreon(t, one.today)
			account := person(t, pool, one.name)
			patreon.members[one.name] = listed{one.status, one.cadence, one.next, one.events}
			for range 2 {
				if err := service.readPatreon(t.Context()); err != nil {
					t.Fatal(err)
				}
			}
			if got := held(t, pool, account, one.today); got != one.want {
				t.Errorf("months and paid = %s, want %s", got, one.want)
			}
		})
	}
}

func TestPatreonRefundTakesMonthBack(t *testing.T) {
	t.Parallel()
	service, patreon, pool := readingPatreon(t, "2026-06-15")
	read := func(name, cadence, status string) string {
		t.Helper()
		patreon.members[name] = listed{"active_patron", cadence, "", status}
		if err := service.readPatreon(t.Context()); err != nil {
			t.Fatal(err)
		}
		var account uuid.UUID
		if err := pool.QueryRow(t.Context(), `select user_id from patreon_accounts where id = $1`, name).Scan(&account); err != nil {
			t.Fatal(err)
		}
		return held(t, pool, account, "2026-06-15")
	}
	person(t, pool, "moss")
	person(t, pool, "fern")
	const may = "subscription 2026-05-12 300 Paid; subscription 2026-06-12 300 "
	for _, step := range []struct{ status, want string }{
		{"Paid", "2 true"}, {"Refund_Pending", "2 true"}, {"Refunded", "1 false"}, {"Paid", "2 true"}, {"Fraud", "1 false"},
	} {
		if got := read("moss", "1", may+step.status); got != step.want {
			t.Errorf("after %s: %s, want %s", step.status, got, step.want)
		}
	}
	read("fern", "12", "subscription 2026-05-10 3600 Paid")
	if got := read("fern", "12", "subscription 2026-05-10 3600 Partially_Refunded"); got != "2 true" {
		t.Errorf("a year refunded in part: %s", got)
	}
	var kept int
	if err := pool.QueryRow(t.Context(), `select cents - refunded_cents from support_payments where patreon_id = 'fern'`).Scan(&kept); err != nil || kept != 600 {
		t.Errorf("kept %d cents of a year with 2 months gone: %v", kept, err)
	}
}

func TestMissingPatreonAnswerChangesNothing(t *testing.T) {
	t.Parallel()
	service, patreon, pool := readingPatreon(t, "2026-06-15")
	account := person(t, pool, "juno")
	juno := listed{"active_patron", "1", "", "pledge_start 2026-05-12 300 valid; subscription 2026-06-12 300 Paid"}
	patreon.members["juno"] = juno
	if err := service.readPatreon(t.Context()); err != nil {
		t.Fatal(err)
	}
	patreon.down = true
	if err := service.readPatreon(t.Context()); err == nil {
		t.Error("nobody is told that Patreon doesn't answer")
	}
	patreon.down, patreon.members = false, map[string]listed{"somebody.else": juno}
	if err := service.readPatreon(t.Context()); err != nil {
		t.Fatal(err)
	}
	if got := held(t, pool, account, "2026-06-15"); got != "2 true" {
		t.Errorf("months and paid = %s, want 2 true", got)
	}
}

func TestRefusedPatreonTokenRenewed(t *testing.T) {
	t.Parallel()
	service, patreon, _ := readingPatreon(t, "2026-06-15")
	patreon.access = "revoked"
	for range 2 {
		if err := service.readPatreon(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	if patreon.renewed != 1 {
		t.Errorf("renewed %d times, want once", patreon.renewed)
	}
}

func TestPatreonSignInFitsOneAccount(t *testing.T) {
	t.Parallel()
	service, patreon, pool := readingPatreon(t, "2026-06-15")
	patreon.access = "none"
	member := api.Account{ID: person(t, pool, "member"), EmailVerified: true}
	other := api.Account{ID: person(t, pool, "other"), EmailVerified: true}
	accounts := map[string]*api.Account{"member": &member, "other": &other}
	router := gin.New()
	Register(api.NewRoutes(router.Group("", api.Sessions(func(_ context.Context, token string) (*api.Account, error) {
		return accounts[token], nil
	})), api.DefaultDeadlines()), service)
	call := func(who, path string, state *http.Cookie) *httptest.ResponseRecorder {
		request := httptest.NewRequest(http.MethodGet, path, nil)
		request.AddCookie(&http.Cookie{Name: api.SessionCookie, Value: who})
		if state != nil {
			request.AddCookie(state)
		}
		answer := httptest.NewRecorder()
		router.ServeHTTP(answer, request)
		return answer
	}
	if answer := call("member", "/v1/auth/patreon?for=page", nil); answer.Code != http.StatusForbidden {
		t.Errorf("a member may connect Illarin's page: %d", answer.Code)
	}
	state := call("member", "/v1/auth/patreon", nil).Result().Cookies()[0]
	const back = "/v1/auth/patreon/callback?code=code&state="
	for name, answer := range map[string]*httptest.ResponseRecorder{
		"another account": call("other", back+state.Value, state),
		"another state":   call("member", back+"forged", state),
		"no cookie":       call("member", back+state.Value, nil),
	} {
		if to := answer.Header().Get("Location"); to != "/settings?patreon=failed" {
			t.Errorf("%s: went to %q", name, to)
		}
	}
	if patreon.renewed != 0 {
		t.Error("a refused sign-in still reached Patreon")
	}
	if to := call("member", back+state.Value, state).Header().Get("Location"); to != "/settings?patreon=connected" {
		t.Errorf("the member's own sign-in went to %q", to)
	}
}

func TestPatreonCountsForOneAccount(t *testing.T) {
	t.Parallel()
	service, patreon, pool := readingPatreon(t, "2026-06-15")
	first, second := person(t, pool, "first"), person(t, pool, "second")
	patreon.members["payer"] = listed{"active_patron", "1", "", "pledge_start 2026-05-12 300 valid; subscription 2026-06-12 300 Paid"}
	if err := service.readPatreon(t.Context()); err != nil {
		t.Fatal(err)
	}
	for _, step := range []struct {
		account       uuid.UUID
		first, second string
	}{{first, "2 true", "0 false"}, {second, "0 false", "2 true"}, {second, "0 false", "2 true"}} {
		if err := service.connect(t.Context(), step.account, "payer"); err != nil {
			t.Fatal(err)
		}
		if a, b := held(t, pool, first, "2026-06-15"), held(t, pool, second, "2026-06-15"); a != step.first || b != step.second {
			t.Errorf("first has %s and second has %s, want %s and %s", a, b, step.first, step.second)
		}
	}
}

func TestForgedPatreonNoticeRefused(t *testing.T) {
	t.Parallel()
	mac := hmac.New(md5.New, []byte("notices"))
	mac.Write([]byte(`{"data":{}}`))
	signature := hex.EncodeToString(mac.Sum(nil))
	patreon := newPatreon(PatreonSettings{ClientID: "id", NoticeSecret: "notices"})
	if !patreon.signed([]byte(`{"data":{}}`), signature) {
		t.Error("Patreon's own notice is refused")
	}
	unset := newPatreon(PatreonSettings{ClientID: "id"})
	if patreon.signed([]byte(`{"data":[]}`), signature) || patreon.signed([]byte(`{"data":{}}`), "") || unset.signed(nil, "") {
		t.Error("a forged notice is taken")
	}
}
