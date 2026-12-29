package style

import (
	"encoding/json"
	"errors"
	"fmt"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

func person(t *testing.T, pool *pgxpool.Pool, handle string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	run(t, pool, `insert into users (id, username) values ($1, $2)`, id, handle)
	return id
}

func run(t *testing.T, pool *pgxpool.Pool, sql string, values ...any) {
	t.Helper()
	if _, err := pool.Exec(t.Context(), sql, values...); err != nil {
		t.Fatal(err)
	}
}

func save(t *testing.T, styles *Service, owner uuid.UUID, many int) []uuid.UUID {
	t.Helper()
	ids := []uuid.UUID{}
	for at := range many {
		asked := SaveStyleRequest{ID: uuid.New(), Name: fmt.Sprint("Style ", at), Style: json.RawMessage(`{"size":40}`)}
		if err := styles.Save(t.Context(), owner, asked); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, asked.ID)
	}
	return ids
}

func TestStylesLockWhenSupportEnds(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	styles := NewService(pool)
	owner := person(t, pool, "maker")
	run(t, pool, `insert into given_support (user_id, starts_on) values ($1, current_date - 60)`, owner)
	ids := save(t, styles, owner, 5)
	yes, name := true, "Renamed"
	if err := styles.Change(t.Context(), owner, ids[3], ChangeStyleRequest{ForNew: &yes}); err != nil {
		t.Fatal(err)
	}

	run(t, pool, `update given_support set ends_on = current_date - 1 where user_id = $1`, owner)
	checkLocks(t, styles, owner, false, false, false, true, true)
	if err := styles.Change(t.Context(), owner, ids[3], ChangeStyleRequest{Name: &name}); !errors.Is(err, ErrLocked) {
		t.Errorf("renaming a locked style: %v", err)
	}
	if got := forNew(t, pool, owner); got != nil {
		t.Errorf("a locked style still dresses new works: %s", got)
	}

	if err := styles.Delete(t.Context(), owner, ids[0]); err != nil {
		t.Fatal(err)
	}
	checkLocks(t, styles, owner, false, false, false, true)
	if got := forNew(t, pool, owner); got == nil {
		t.Error("the unlocked style doesn't dress new works")
	}
}

func checkLocks(t *testing.T, styles *Service, owner uuid.UUID, want ...bool) {
	t.Helper()
	found, err := styles.List(t.Context(), owner)
	if err != nil {
		t.Fatal(err)
	}
	got := []bool{}
	for _, one := range found.Styles {
		got = append(got, one.Locked)
	}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("locked %v, want %v", got, want)
	}
}

func forNew(t *testing.T, pool *pgxpool.Pool, owner uuid.UUID) json.RawMessage {
	t.Helper()
	tx, err := pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(t.Context())
	found, err := ForNew(t.Context(), tx, owner)
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func TestStylesStopAtLimit(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	styles := NewService(pool)
	owner := person(t, pool, "maker")
	save(t, styles, owner, 3)
	if err := styles.Save(t.Context(), owner, SaveStyleRequest{ID: uuid.New(), Name: "Fourth", Style: json.RawMessage(`{}`)}); !errors.Is(err, ErrFull) {
		t.Errorf("a fourth style: %v", err)
	}
}

func TestStylesBelongToOwner(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	styles := NewService(pool)
	owner, other := person(t, pool, "maker"), person(t, pool, "other")
	id, name := save(t, styles, owner, 1)[0], "Taken"
	if err := styles.Change(t.Context(), other, id, ChangeStyleRequest{Name: &name}); !errors.Is(err, ErrNotFound) {
		t.Errorf("changing someone else's style: %v", err)
	}
	if err := styles.Delete(t.Context(), other, id); !errors.Is(err, ErrNotFound) {
		t.Errorf("deleting someone else's style: %v", err)
	}
}
