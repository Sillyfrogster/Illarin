package storage

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// RemoveWorks deletes works with their versions and private prompts; the cleanup takes the files
func RemoveWorks(ctx context.Context, tx pgx.Tx, ids []uuid.UUID) error {
	for _, step := range []string{
		`update works set deleted_at = coalesce(deleted_at, now()),
		        recoverable_until = least(recoverable_until, now()), published_version_id = null
		  where id = any($1)`,
		`delete from work_versions where work_id = any($1)`,
		`delete from works where id = any($1)`,
	} {
		if _, err := tx.Exec(ctx, step, ids); err != nil {
			return fmt.Errorf("remove works: %w", err)
		}
	}
	return nil
}
