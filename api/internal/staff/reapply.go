package staff

import (
	"context"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// a database that already saw a change keeps what it has
func Reapply(ctx context.Context, pool *pgxpool.Pool, list removal.List) (int, error) {
	if err := removal.BarAgain(ctx, pool, list); err != nil {
		return 0, err
	}
	applied := 0
	for _, removed := range list.Removals {
		var newer bool
		err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) (err error) {
			if newer, err = removal.IsNewer(ctx, tx, removed); err != nil || !newer {
				return err
			}
			if err := reapply(ctx, tx, removed); err != nil {
				return err
			}
			return removal.RecordCopied(ctx, tx, removed)
		})
		if err != nil {
			return applied, fmt.Errorf("apply the removal of %s %s again: %w", removed.Kind, removed.ID, err)
		}
		if newer {
			applied++
		}
	}
	return applied, nil
}

func reapply(ctx context.Context, tx pgx.Tx, removed removal.Removal) error {
	switch {
	case removed.Kind == removal.Work && removed.State == removal.Erased:
		return storage.RemoveWorks(ctx, tx, []uuid.UUID{removed.ID})
	case removed.Kind == removal.Account && removed.State == removal.Erased:
		return eraseAgain(ctx, tx, removed.ID)
	case removed.Kind == removal.Account && removed.State == removal.Kept:
		if err := reopen(ctx, tx, removed.ID); !errors.Is(err, account.ErrNotClosing) {
			return err
		}
		return nil
	case removed.Kind == removal.Account && removed.State == removal.Closing && removed.ClosingSince != nil:
		return closeAgain(ctx, tx, removed)
	}
	return fmt.Errorf("a list entry says %q", removed.State)
}

// posts erased before the account are back in an old backup
func eraseAgain(ctx context.Context, tx pgx.Tx, id uuid.UUID) error {
	if _, err := tx.Exec(ctx, `delete from posts where author_id = $1`, id); err != nil {
		return fmt.Errorf("erase the posts of an account: %w", err)
	}
	return account.Erase(ctx, tx, id)
}

// the 30 days still count from the first closing date
func closeAgain(ctx context.Context, tx pgx.Tx, removed removal.Removal) error {
	if err := reopen(ctx, tx, removed.ID); err != nil && !errors.Is(err, account.ErrNotClosing) {
		return err
	}
	hide := account.Hide
	if removed.Lock != nil {
		hide = account.HideClosed
	}
	_, err := hide(ctx, tx, removed.ID, *removed.ClosingSince)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if removed.Lock != nil {
		lock := api.Lock{Closed: true, Reason: removed.Lock.Reason, MayCopy: removed.Lock.MayCopy}
		if err := putLock(ctx, tx, removed.ID, nil, lock); err != nil {
			return err
		}
	}
	if err := db.New(tx).DeleteSessionsForUser(ctx, pgtype.UUID{Bytes: removed.ID, Valid: true}); err != nil {
		return fmt.Errorf("sign out every device: %w", err)
	}
	return nil
}
