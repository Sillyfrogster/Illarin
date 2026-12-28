package staff_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/google/uuid"
)

func (s restrictedStack) listed(t *testing.T, id uuid.UUID) removal.Removal {
	t.Helper()
	list, err := removal.Read(t.Context(), s.pool)
	if err != nil {
		t.Fatal(err)
	}
	for _, one := range list.Removals {
		if one.ID == id {
			return one
		}
	}
	return removal.Removal{}
}

func TestRemovalsListed(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	stack.act(t, stack.owner, http.MethodPost, "/v1/account/closing", `{"password":"`+password+`"}`, http.StatusNoContent)
	if one := stack.listed(t, stack.ownerID); one.State != removal.Closing || one.ClosingSince == nil || one.Lock != nil {
		t.Fatalf("closed by its owner = %+v", one)
	}
	stack.act(t, stack.admin, http.MethodPut, closing, `{"reason":"Spam."}`, http.StatusNoContent)
	if one := stack.listed(t, stack.ownerID); one.Lock == nil || one.Lock.Reason != "Spam." {
		t.Fatalf("closed by staff = %+v", one)
	}
	stack.act(t, stack.admin, http.MethodDelete, closing, "", http.StatusNoContent)
	if one := stack.listed(t, stack.ownerID); one.State != removal.Kept || one.Lock != nil {
		t.Fatalf("reopened = %+v", one)
	}
	stack.act(t, stack.admin, http.MethodPut, closing, `{"reason":"Spam."}`, http.StatusNoContent)
	accounts := apitest.NewAccounts(stack.pool, stack.outbox, nil, nil)
	if err := accounts.RemoveClosed(t.Context(), time.Now().Add(31*24*time.Hour)); err != nil {
		t.Fatal(err)
	}
	if one := stack.listed(t, stack.ownerID); one.State != removal.Erased {
		t.Fatalf("erased = %+v", one)
	}
}

func TestListAppliedToRestoredBackup(t *testing.T) {
	t.Parallel()
	stack := newRestrictedStack(t)
	workID := uuid.MustParse(apitest.PublishedCharacter(t, stack.router, stack.owner))
	kept := apitest.PublishedCharacter(t, stack.router, stack.member(t, "reader@example.com", "moon.reader"))
	stack.member(t, "gone@example.com", "gone.person")
	stack.member(t, "banned@example.com", "banned.person")
	gone, banned := accountID(t, stack.pool, "gone.person"), accountID(t, stack.pool, "banned.person")
	if _, err := stack.pool.Exec(t.Context(), `
		insert into posts (id, author_id, category_id, title, body)
		select gen_random_uuid(), $1, id, 'An old post', '' from blog_categories limit 1
	`, gone); err != nil {
		t.Fatal(err)
	}
	since, reopened := time.Now().Add(-10*24*time.Hour), accountID(t, stack.pool, "moon.reader")
	list := removal.List{Removals: []removal.Removal{
		{ID: workID, Kind: removal.Work, State: removal.Erased, ChangedAt: time.Now()},
		{ID: gone, Kind: removal.Account, State: removal.Erased, ChangedAt: time.Now()},
		{ID: uuid.New(), Kind: removal.Account, State: removal.Closing, ClosingSince: &since, ChangedAt: time.Now()},
		{ID: banned, Kind: removal.Account, State: removal.Closing, ClosingSince: &since, ChangedAt: time.Now(),
			Lock: &removal.Lock{Reason: "Spam."}},
		{ID: reopened, Kind: removal.Account, State: removal.Closing, ClosingSince: &since, ChangedAt: time.Now()},
	}}
	if applied, err := staff.Reapply(t.Context(), stack.pool, list); err != nil || applied != 5 {
		t.Fatalf("applied %d (%v)", applied, err)
	}
	reader := stack.member(t, "new@example.com", "new.reader")
	stack.get(t, reader, "/v1/works/"+workID.String(), http.StatusNotFound)
	stack.get(t, reader, "/v1/works/"+kept, http.StatusNotFound)
	stack.get(t, reader, "/v1/profiles/gone.person", http.StatusNotFound)
	stack.get(t, reader, "/v1/profiles/"+ownerHandle, http.StatusOK)
	if one := stack.listed(t, banned); one.Lock == nil || !one.ClosingSince.Equal(since.Truncate(time.Microsecond)) {
		t.Fatalf("closed by staff = %+v, want since %s", one, since)
	}

	list.Removals[4].ChangedAt = time.Now()
	list.Removals[4].State, list.Removals[4].ClosingSince = removal.Kept, nil
	if applied, err := staff.Reapply(t.Context(), stack.pool, list); err != nil || applied != 1 {
		t.Fatalf("applied %d the second time (%v)", applied, err)
	}
	stack.get(t, reader, "/v1/works/"+kept, http.StatusOK)
	if waiting, err := removal.Waiting(t.Context(), stack.pool); err != nil || waiting {
		t.Fatalf("the applied list waits to be copied again (%v)", err)
	}
}
