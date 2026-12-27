package support

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func person(t *testing.T, pool *pgxpool.Pool, handle string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	run(t, pool, `insert into users (id, username) values ($1, $2)`, id, handle)
	run(t, pool, `insert into patreon_accounts (id, user_id) values ($1, $2)`, handle, id)
	return id
}

func run(t *testing.T, pool *pgxpool.Pool, sql string, values ...any) {
	t.Helper()
	if _, err := pool.Exec(t.Context(), sql, values...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// paid reads "day months cents", refund "day cents", given "from until"
func TestSupportedMonths(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	const today = "2026-06-15"
	for _, one := range []struct {
		handle, paid, given string
		disconnected        string
		months              int
		active              bool
	}{
		{handle: "five.months", paid: "2026-02-10 1 300; 2026-03-10 1 300; 2026-04-10 1 300; 2026-05-10 1 300; 2026-06-10 1 300", months: 5, active: true},
		{handle: "stopped", paid: "2025-01-31 1 300; 2025-02-28 1 300", months: 2},
		{handle: "came.back", paid: "2025-01-31 1 300; 2025-02-28 1 300; 2026-06-01 1 300", months: 3, active: true},
		{handle: "refunded", paid: "2026-05-15 1 300; 2026-06-14 1 300 2026-06-15 300", months: 1},
		{handle: "one.year", paid: "2026-04-15 12 3600", months: 3, active: true},
		{handle: "part.of.year", paid: "2026-01-20 12 3600 2026-04-02 2700", months: 3},
		{handle: "pays.more", paid: "2026-06-01 1 1000", months: 1, active: true},
		{handle: "pays.less", paid: "2026-06-01 1 200", months: 0},
		{handle: "twice", paid: "2026-06-01 1 300; 2026-06-09 1 300", months: 1, active: true},
		{handle: "paid.and.given", paid: "2026-05-20 1 300", given: "2026-05-10 2026-07-10", months: 2, active: true},
		{handle: "given.again", given: "2026-01-10 2026-02-20; 2026-02-25 2026-03-01; 2026-06-15 2026-09-15", months: 3, active: true},
		{handle: "always.given", given: "2025-06-30 -", months: 12, active: true},
		{handle: "given.by.mistake", given: "2026-06-15 2026-06-15", months: 0},
		{handle: "disconnected", paid: "2026-03-20 12 3600", disconnected: "2026-04-25", months: 2},
	} {
		id := person(t, pool, one.handle)
		for at, paid := range split(one.paid) {
			var refundedOn, refunded any
			if refunded = 0; len(paid) > 3 {
				refundedOn, refunded = paid[3], paid[4]
			}
			run(t, pool, `insert into support_payments (id, patreon_id, starts_on, months, cents, refunded_on, refunded_cents)
				values ($1, $2, $3::text::date, $4::text::int, $5::text::int, $6::text::date, $7::text::int)`,
				fmt.Sprint(one.handle, at), one.handle, paid[0], paid[1], paid[2], refundedOn, fmt.Sprint(refunded))
		}
		for _, given := range split(one.given) {
			run(t, pool, `insert into given_support (user_id, starts_on, ends_on) values ($1, $2::text::date, nullif($3::text, '-')::date)`,
				id, given[0], given[1])
		}
		if one.disconnected != "" {
			run(t, pool, `update patreon_accounts set disconnected_on = $2::text::date where id = $1`, one.handle, one.disconnected)
		}
		var months int
		var active bool
		if err := pool.QueryRow(t.Context(), `
			select coalesce(max(months), 0), coalesce(bool_or(paid or given), false) from support_on($2::text::date) where user_id = $1
		`, id, today).Scan(&months, &active); err != nil {
			t.Fatal(err)
		}
		if months != one.months || active != one.active {
			t.Errorf("%s has %d months, active %t, want %d and %t", one.handle, months, active, one.months, one.active)
		}
	}
}

func split(list string) [][]string {
	found := [][]string{}
	for _, one := range strings.Split(list, ";") {
		if words := strings.Fields(one); len(words) > 0 {
			found = append(found, words)
		}
	}
	return found
}

func TestReturningKeepsPaidMonths(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	first := person(t, pool, "first.account")
	run(t, pool, `insert into support_payments (id, patreon_id, starts_on, months, cents) values ('one', 'first.account', '2026-01-10', 1, 300)`)
	run(t, pool, `delete from users where id = $1`, first)
	second := uuid.New()
	run(t, pool, `insert into users (id, username) values ($1, 'second.account')`, second)
	run(t, pool, `update patreon_accounts set user_id = $1 where id = 'first.account'`, second)
	own, err := NewService(pool, PatreonSettings{}).Own(t.Context(), second)
	if err != nil || own.Months != 1 {
		t.Fatalf("months = %d, want 1: %v", own.Months, err)
	}
}

func TestBillCountsOnlyPayments(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	given := person(t, pool, "given")
	run(t, pool, `insert into given_support (user_id, starts_on) values ($1, '2026-01-01')`, given)
	person(t, pool, "yearly")
	run(t, pool, `insert into support_payments (id, patreon_id, starts_on, months, cents) values ('year', 'yearly', '2026-05-15', 12, 3600)`)
	service := NewService(pool, PatreonSettings{})
	service.now = func() time.Time { return time.Date(2026, 6, 15, 12, 0, 0, 0, time.UTC) }
	bill, err := service.Bill(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if want := (Bill{Month: "2026-06", Cents: 3100, CameIn: 259}); bill != want {
		t.Errorf("bill = %+v, want %+v", bill, want)
	}
}

func TestLeftoverMoneyPaysAhead(t *testing.T) {
	t.Parallel()
	month := func(ahead int, cents float64) monthIn {
		return monthIn{Month: time.Date(2026, time.Month(6+ahead), 1, 0, 0, 0, 0, time.UTC), Cents: cents}
	}
	now := time.Date(2026, 6, 15, 0, 0, 0, 0, time.UTC)
	for name, one := range map[string]struct {
		months   []monthIn
		leftOver int
		ahead    int
	}{
		"nothing":                  {},
		"short month":              {months: []monthIn{month(0, 3000)}},
		"past shortfall forgotten": {months: []monthIn{month(-2, 100), month(-1, 4100)}, leftOver: 1000},
		"three months at most":     {months: []monthIn{month(-3, 90000), month(0, 3100)}, leftOver: 3100, ahead: 1},
		"yearly money ahead":       {months: []monthIn{month(0, 3100), month(1, 3100), month(2, 3000)}, ahead: 1},
		"far past the bill":        {months: []monthIn{month(0, 90000)}, ahead: 3},
	} {
		if bill := billFor(one.months, now); bill.LeftOver != one.leftOver || bill.Ahead != one.ahead {
			t.Errorf("%s: bill = %+v, want %d left over and %d ahead", name, bill, one.leftOver, one.ahead)
		}
	}
}
