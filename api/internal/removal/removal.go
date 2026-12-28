package removal

import (
	"context"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Kind string

const (
	Work    Kind = "work"
	Account Kind = "account"
)

type State string

const (
	Erased  State = "erased"
	Closing State = "closing"
	Kept    State = "kept"
)

type Removal struct {
	ID           uuid.UUID  `json:"id"`
	Kind         Kind       `json:"kind"`
	State        State      `json:"state"`
	ClosingSince *time.Time `json:"closingSince,omitempty"`
	ChangedAt    time.Time  `json:"changedAt"`
	Lock         *Lock      `json:"lock,omitempty"`
}

// only an account that staff closed has one
type Lock struct {
	Reason  string `json:"reason"`
	MayCopy bool   `json:"mayCopy"`
}

type BlockedFile struct {
	SHA256    []byte    `json:"sha256"`
	Reason    string    `json:"reason"`
	BlockedAt time.Time `json:"blockedAt"`
	BlockedBy uuid.UUID `json:"blockedBy"`
}

// BarredSignUps are hashes of email addresses and Discord ids
type List struct {
	Removals      []Removal     `json:"removals"`
	BlockedFiles  []BlockedFile `json:"blockedFiles"`
	BarredSignUps [][]byte      `json:"barredSignUps"`
}

func Record(ctx context.Context, tx pgx.Tx, removed Removal) error {
	if _, err := tx.Exec(ctx, `
		insert into removals (id, kind, state, closing_since) values ($1, $2, $3, $4)
		on conflict (id) do update
		   set state = excluded.state, closing_since = excluded.closing_since,
		       changed_at = excluded.changed_at, copied = false
	`, removed.ID, removed.Kind, removed.State, removed.ClosingSince); err != nil {
		return fmt.Errorf("list a removal: %w", err)
	}
	return nil
}

func Waiting(ctx context.Context, q db.DBTX) (bool, error) {
	var waiting bool
	if err := q.QueryRow(ctx, `select exists (select from removals where not copied)`).Scan(&waiting); err != nil {
		return false, fmt.Errorf("look for removals to copy: %w", err)
	}
	return waiting, nil
}

func Read(ctx context.Context, q db.DBTX) (List, error) {
	rows, err := q.Query(ctx, `
		select removed.id, removed.kind, removed.state, removed.closing_since, removed.changed_at, lock.reason, lock.may_copy
		  from removals removed
		  left join account_locks lock on lock.user_id = removed.id and lock.closed and removed.state = 'closing'
		 order by removed.changed_at
	`)
	if err != nil {
		return List{}, fmt.Errorf("read the removals: %w", err)
	}
	var list List
	list.Removals, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (removed Removal, err error) {
		var reason *string
		var mayCopy *bool
		err = row.Scan(&removed.ID, &removed.Kind, &removed.State, &removed.ClosingSince, &removed.ChangedAt, &reason, &mayCopy)
		if reason != nil {
			removed.Lock = &Lock{Reason: *reason, MayCopy: *mayCopy}
		}
		return removed, err
	})
	if err != nil {
		return List{}, fmt.Errorf("read the removals: %w", err)
	}
	rows, err = q.Query(ctx, `select sha256, reason_code, purged_at, actor_id from blob_tombstones order by purged_at, sha256`)
	if err != nil {
		return List{}, fmt.Errorf("read the blocked files: %w", err)
	}
	if list.BlockedFiles, err = pgx.CollectRows(rows, pgx.RowToStructByPos[BlockedFile]); err != nil {
		return List{}, fmt.Errorf("read the blocked files: %w", err)
	}
	rows, err = q.Query(ctx, `select hash from barred_sign_ups order by barred_at, hash`)
	if err != nil {
		return List{}, fmt.Errorf("read the barred sign-ups: %w", err)
	}
	if list.BarredSignUps, err = pgx.CollectRows(rows, pgx.RowTo[[]byte]); err != nil {
		return List{}, fmt.Errorf("read the barred sign-ups: %w", err)
	}
	return list, nil
}

// an entry that changed after the list was read stays uncopied
func MarkCopied(ctx context.Context, q db.DBTX, list List) error {
	ids, changes := make([]uuid.UUID, len(list.Removals)), make([]time.Time, len(list.Removals))
	for i, removed := range list.Removals {
		ids[i], changes[i] = removed.ID, removed.ChangedAt
	}
	if _, err := q.Exec(ctx, `
		update removals set copied = true
		  from unnest($1::uuid[], $2::timestamptz[]) as sent (id, changed_at)
		 where removals.id = sent.id and removals.changed_at = sent.changed_at and not removals.copied
	`, ids, changes); err != nil {
		return fmt.Errorf("mark the removals as copied: %w", err)
	}
	return nil
}

func IsNewer(ctx context.Context, tx pgx.Tx, removed Removal) (bool, error) {
	var known bool
	if err := tx.QueryRow(ctx, `
		select exists (select from removals where id = $1 and changed_at >= $2)
	`, removed.ID, removed.ChangedAt).Scan(&known); err != nil {
		return false, fmt.Errorf("look for a removal: %w", err)
	}
	return !known, nil
}

func Restore(ctx context.Context, tx pgx.Tx, removed Removal) error {
	if _, err := tx.Exec(ctx, `
		insert into removals (id, kind, state, closing_since, changed_at, copied) values ($1, $2, $3, $4, $5, true)
		on conflict (id) do update
		   set state = excluded.state, closing_since = excluded.closing_since,
		       changed_at = excluded.changed_at, copied = true
	`, removed.ID, removed.Kind, removed.State, removed.ClosingSince, removed.ChangedAt); err != nil {
		return fmt.Errorf("put a removal back on the list: %w", err)
	}
	return nil
}

func RestoreBarred(ctx context.Context, q db.DBTX, list List) error {
	if _, err := q.Exec(ctx, `
		insert into barred_sign_ups (hash) select unnest($1::bytea[]) on conflict do nothing
	`, list.BarredSignUps); err != nil {
		return fmt.Errorf("bar signing up again: %w", err)
	}
	for _, file := range list.BlockedFiles {
		if _, err := q.Exec(ctx, `
			insert into blob_tombstones (sha256, reason_code, purged_at, actor_id) values ($1, $2, $3, $4)
			on conflict (sha256) do nothing
		`, file.SHA256, file.Reason, file.BlockedAt, file.BlockedBy); err != nil {
			return fmt.Errorf("block a file again: %w", err)
		}
	}
	return nil
}
