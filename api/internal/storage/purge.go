package storage

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Block bars files from ever being stored again and takes them away from everything that uses them
func Block(ctx context.Context, tx pgx.Tx, blobIDs []uuid.UUID, reasonCode string, actorID uuid.UUID) error {
	rows, err := tx.Query(ctx, `select sha256 from blobs where id = any($1) order by sha256`, blobIDs)
	if err != nil {
		return fmt.Errorf("find files to block: %w", err)
	}
	digests, err := pgx.CollectRows(rows, pgx.RowTo[[]byte])
	if err != nil {
		return fmt.Errorf("find files to block: %w", err)
	}
	for _, digest := range digests {
		if err := postgres.LockBlobDigest(ctx, tx, digest); err != nil {
			return fmt.Errorf("lock a file to block: %w", err)
		}
		if _, err := tx.Exec(ctx, `
			insert into blob_tombstones (sha256, reason_code, purged_at, actor_id) values ($1, $2, now(), $3)
			on conflict (sha256) do nothing
		`, digest, reasonCode, actorID); err != nil {
			return fmt.Errorf("block a file: %w", err)
		}
	}
	return releaseBlocked(ctx, tx, blobIDs)
}

func releaseBlocked(ctx context.Context, tx pgx.Tx, blobIDs []uuid.UUID) error {
	for _, statement := range []string{
		`update upload_operations
		    set status = 'failed', failure_reason = 'internal_failure',
		        lease_token = null, lease_expires_at = null, updated_at = now()
		  where blob_id = any($1) and status <> 'success'`,
		`update upload_operations set blob_id = null where blob_id = any($1)`,
		`update work_media set blob_id = null where blob_id = any($1)`,
		`update work_original_files set blob_id = null where blob_id = any($1)`,
		`update work_files set blob_id = null where blob_id = any($1)`,
		`update post_media set blob_id = null where blob_id = any($1)`,
		`delete from profile_media where blob_id = any($1)`,
		`delete from theme_photos where blob_id = any($1)`,
	} {
		if _, err := tx.Exec(ctx, statement, blobIDs); err != nil {
			return fmt.Errorf("take a blocked file away: %w", err)
		}
	}
	return nil
}

// DeleteBlocked deletes the bytes of every blocked file; the next cleanup retries one that fails
func (s *Cleanup) DeleteBlocked(ctx context.Context) error {
	rows, err := s.pool.Query(ctx, `
		select blob.id, blob.sha256 from blobs blob
		  join blob_tombstones tombstone on tombstone.sha256 = blob.sha256
		 order by tombstone.purged_at, blob.id
	`)
	if err != nil {
		return fmt.Errorf("list blocked files: %w", err)
	}
	type blocked struct {
		ID     uuid.UUID
		Digest []byte
	}
	files, err := pgx.CollectRows(rows, pgx.RowToStructByPos[blocked])
	if err != nil {
		return fmt.Errorf("list blocked files: %w", err)
	}
	var failed error
	for _, file := range files {
		failed = errors.Join(failed, s.deleteBlocked(ctx, file.ID, [sha256.Size]byte(file.Digest)))
	}
	return failed
}

func (s *Cleanup) deleteBlocked(ctx context.Context, blobID uuid.UUID, digest [sha256.Size]byte) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin deleting a blocked file: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := postgres.LockBlobDigest(ctx, tx, digest[:]); err != nil {
		return fmt.Errorf("lock a blocked file: %w", err)
	}
	if err := releaseBlocked(ctx, tx, []uuid.UUID{blobID}); err != nil {
		return err
	}
	if err := postgres.LockBlobDeletionAgainstBackup(ctx, tx); err != nil {
		return fmt.Errorf("lock physical blob deletion against backup: %w", err)
	}
	if err := s.store.DeleteImageSizes(ctx, digest); err != nil {
		return fmt.Errorf("delete a blocked file's image sizes: %w", err)
	}
	if err := s.store.Delete(ctx, blobID); err != nil && !errors.Is(err, ErrBlobNotFound) {
		return fmt.Errorf("delete a blocked file: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from blobs where id = $1`, blobID); err != nil {
		return fmt.Errorf("delete a blocked file's record: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit deleting a blocked file: %w", err)
	}
	return nil
}
