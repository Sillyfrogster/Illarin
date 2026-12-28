package storage

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/postgres"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// CleanupDelay is how long a marked blob waits before its bytes go
const CleanupDelay = 24 * time.Hour
const cleanupInterval = time.Hour

type CleanupResult struct {
	Marked  int64
	Deleted int
}

func (s *Cleanup) Cleanup(ctx context.Context) (CleanupResult, error) {
	now := s.now()
	if err := s.deleteExpiredVersions(ctx); err != nil {
		return CleanupResult{}, err
	}
	if err := s.deleteUnusedFiles(ctx, now); err != nil {
		return CleanupResult{}, err
	}
	if err := s.dropUnusedNotePictures(ctx, now); err != nil {
		return CleanupResult{}, err
	}
	if _, err := s.store.RecordOrphans(ctx); err != nil {
		return CleanupResult{}, fmt.Errorf("record filesystem orphans: %w", err)
	}
	blockedError := s.DeleteBlocked(ctx)
	marked, err := s.pool.Exec(ctx, `
		insert into blob_cleanup_marks (blob_id, marked_at)
		select blob.id, $1
		  from blobs blob
		 where not exists (select 1 from blob_cleanup_marks mark where mark.blob_id = blob.id)
		   and not `+liveBlobReferenceExpression("blob.id", "$1"), now)
	if err != nil {
		return CleanupResult{}, fmt.Errorf("mark unreferenced blobs: %w", err)
	}
	result := CleanupResult{Marked: marked.RowsAffected()}

	rows, err := s.pool.Query(ctx, `
		select blob_id from blob_cleanup_marks where marked_at <= $1 order by marked_at, blob_id
	`, now.Add(-CleanupDelay))
	if err != nil {
		return CleanupResult{}, fmt.Errorf("list marked blobs: %w", err)
	}
	var candidates []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return CleanupResult{}, fmt.Errorf("read marked blob: %w", err)
		}
		candidates = append(candidates, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return CleanupResult{}, fmt.Errorf("list marked blobs: %w", err)
	}
	rows.Close()

	for _, id := range candidates {
		deleted, err := s.deleteMarkedBlob(ctx, id, now)
		if err != nil {
			return result, err
		}
		if deleted {
			result.Deleted++
		}
	}
	return result, blockedError
}

func (s *Cleanup) deleteExpiredVersions(ctx context.Context) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin expired history cleanup: %w", err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `
		update works set published_version_id = null
		 where deleted_at is not null and recoverable_until <= now()
		   and published_version_id is not null
	`); err != nil {
		return fmt.Errorf("release expired published versions: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from private_prompts prompt using works a
		where prompt.work_id = a.id and a.deleted_at is not null and a.recoverable_until <= now()`); err != nil {
		return fmt.Errorf("remove expired private prompts from the old table: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from work_versions s using works a
		where s.work_id = a.id and a.deleted_at is not null and a.recoverable_until <= now()`); err != nil {
		return fmt.Errorf("remove expired history: %w", err)
	}
	return tx.Commit(ctx)
}

// deleteUnusedFiles lets go of theme files that no version of their work holds any more
func (s *Cleanup) deleteUnusedFiles(ctx context.Context, now time.Time) error {
	_, err := s.pool.Exec(ctx, `
		delete from work_files file
		 where file.created_at <= $1
		   and not exists (select from work_parts part where part.files @> array[file.id])
	`, now.Add(-CleanupDelay))
	if err != nil {
		return fmt.Errorf("remove unused theme files: %w", err)
	}
	return nil
}

// a work left alone for a day can no longer undo taking a picture out
func (s *Cleanup) dropUnusedNotePictures(ctx context.Context, now time.Time) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `set local illarin.updating_page = 'on'`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			with unused as materialized (
				select kept.version_id, kept.media_id, kept.work_id
				  from work_version_media kept
				  join work_media media on media.id = kept.media_id
				  join work_versions version on version.id = kept.version_id
				  join works work on work.id = kept.work_id
				 where media.role = 'notes' and media.created_at <= $1 and work.updated_at <= $1
				   and position(media.id::text in version.creator_notes || version.notes || version.look::text) = 0
				   and not exists (select from work_parts part
				                    where part.version_id = version.id and position(media.id::text in part.content::text) > 0)
			), elsewhere as materialized (
				select picture.media_id from (select distinct media_id, work_id from unused) picture
				 where exists (select from work_versions other where other.work_id <> picture.work_id
				                  and position(picture.media_id::text in other.creator_notes || other.notes || other.look::text) > 0)
				    or exists (select from work_parts part join work_versions other on other.id = part.version_id
				                where other.work_id <> picture.work_id and position(picture.media_id::text in part.content::text) > 0)
			)
			delete from work_version_media kept using unused
			 where kept.version_id = unused.version_id and kept.media_id = unused.media_id
			   and unused.media_id not in (select media_id from elsewhere)
		`, now.Add(-CleanupDelay)); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			delete from work_media media using works work
			 where work.id = media.work_id and media.role = 'notes'
			   and media.created_at <= $1 and work.updated_at <= $1
			   and not exists (select from work_version_media kept where kept.media_id = media.id)
		`, now.Add(-CleanupDelay))
		return err
	})
	if err != nil {
		return fmt.Errorf("remove pictures taken out of notes: %w", err)
	}
	return nil
}

func (s *Cleanup) RunCleanup(ctx context.Context, report func(error)) {
	s.runCleanup(ctx, cleanupInterval, report)
}

func (s *Cleanup) runCleanup(ctx context.Context, interval time.Duration, report func(error)) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		if _, err := s.Cleanup(ctx); err != nil && !errors.Is(err, context.Canceled) && report != nil {
			report(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Cleanup) deleteMarkedBlob(ctx context.Context, id uuid.UUID, now time.Time) (bool, error) {
	ready, err := s.prepareMarkedBlob(ctx, id, now)
	if err != nil || !ready {
		return false, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, fmt.Errorf("begin blob cleanup: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := LockBlobDigest(ctx, tx, id); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return false, nil
		}
		return false, err
	}

	var marked pgtype.Timestamptz
	if err := tx.QueryRow(ctx,
		`select marked_at from blob_cleanup_marks where blob_id = $1 for update`, id,
	).Scan(&marked); errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	} else if err != nil {
		return false, fmt.Errorf("lock marked blob: %w", err)
	}
	if !marked.Valid || marked.Time.After(now.Add(-CleanupDelay)) {
		return false, nil
	}

	referenced, err := blobHasLiveReference(ctx, tx, id, now)
	if err != nil {
		return false, err
	}
	if referenced {
		if _, err := tx.Exec(ctx, `delete from blob_cleanup_marks where blob_id = $1`, id); err != nil {
			return false, fmt.Errorf("clear blob cleanup mark: %w", err)
		}
		if err := tx.Commit(ctx); err != nil {
			return false, fmt.Errorf("commit cancelled blob cleanup: %w", err)
		}
		return false, nil
	}

	var digestBytes []byte
	if err := tx.QueryRow(ctx, `select sha256 from blobs where id = $1`, id).Scan(&digestBytes); err != nil {
		return false, fmt.Errorf("read the cleaned-up blob digest: %w", err)
	}
	var digest [32]byte
	copy(digest[:], digestBytes)
	if err := postgres.LockBlobDeletionAgainstBackup(ctx, tx); err != nil {
		return false, fmt.Errorf("lock physical blob deletion against backup: %w", err)
	}
	if err := s.store.DeleteImageSizes(ctx, digest); err != nil {
		return false, fmt.Errorf("delete the cleaned-up blob's image sizes: %w", err)
	}
	if err := s.store.Delete(ctx, id); err != nil && !errors.Is(err, ErrBlobNotFound) {
		return false, fmt.Errorf("delete the cleaned-up blob bytes: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from blobs where id = $1`, id); err != nil {
		return false, fmt.Errorf("delete the cleaned-up blob record: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return false, fmt.Errorf("commit blob cleanup: %w", err)
	}
	return true, nil
}

func (s *Cleanup) prepareMarkedBlob(ctx context.Context, id uuid.UUID, now time.Time) (bool, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return false, fmt.Errorf("begin blob cleanup preparation: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := LockBlobDigest(ctx, tx, id); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return false, nil
		}
		return false, err
	}
	var marked pgtype.Timestamptz
	if err := tx.QueryRow(ctx,
		`select marked_at from blob_cleanup_marks where blob_id = $1 for update`, id,
	).Scan(&marked); errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	} else if err != nil {
		return false, fmt.Errorf("lock marked blob for preparation: %w", err)
	}
	if !marked.Valid || marked.Time.After(now.Add(-CleanupDelay)) {
		return false, nil
	}
	referenced, err := blobHasLiveReference(ctx, tx, id, now)
	if err != nil {
		return false, err
	}
	if referenced {
		if _, err := tx.Exec(ctx, `delete from blob_cleanup_marks where blob_id = $1`, id); err != nil {
			return false, fmt.Errorf("clear blob cleanup mark: %w", err)
		}
		if err := tx.Commit(ctx); err != nil {
			return false, fmt.Errorf("commit cancelled blob cleanup: %w", err)
		}
		return false, nil
	}
	if err := releaseExpiredReferences(ctx, tx, id, now); err != nil {
		return false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return false, fmt.Errorf("commit blob cleanup preparation: %w", err)
	}
	return true, nil
}

func LockBlobDigest(ctx context.Context, tx pgx.Tx, id uuid.UUID) error {
	var digest []byte
	if err := tx.QueryRow(ctx, `select sha256 from blobs where id = $1`, id).Scan(&digest); err != nil {
		return err
	}
	return postgres.LockBlobDigest(ctx, tx, digest)
}

func blobHasLiveReference(ctx context.Context, tx pgx.Tx, id uuid.UUID, now time.Time) (bool, error) {
	var referenced bool
	err := tx.QueryRow(ctx, "select "+liveBlobReferenceExpression("$1", "$2"), id, now).Scan(&referenced)
	if err != nil {
		return false, fmt.Errorf("recheck blob references: %w", err)
	}
	return referenced, nil
}

func liveBlobReferenceExpression(blobID, at string) string {
	return `exists (
		select 1 from upload_operations operation
		 where operation.blob_id = ` + blobID + `
		   and operation.status in ('pending', 'processing')
		union all
		select 1 from work_original_files original
		  join works work on work.id = original.work_id
		 where original.blob_id = ` + blobID + `
		   and (work.deleted_at is null or work.recoverable_until > ` + at + `)
		union all
		select 1 from work_media media
		  join works work on work.id = media.work_id
		 where media.blob_id = ` + blobID + `
		   and (work.deleted_at is null or work.recoverable_until > ` + at + `)
		union all
		select 1 from work_files file
		  join works work on work.id = file.work_id
		 where file.blob_id = ` + blobID + `
		   and (work.deleted_at is null or work.recoverable_until > ` + at + `)
		union all
		select 1 from profile_media media where media.blob_id = ` + blobID + `
		union all
		select 1 from theme_photos photo where photo.blob_id = ` + blobID + `
		union all
		select 1 from post_media media
		  join post_media_uses use on use.media_id = media.id
		 where media.blob_id = ` + blobID + `
	)`
}

func releaseExpiredReferences(ctx context.Context, tx pgx.Tx, id uuid.UUID, now time.Time) error {
	statements := []string{
		`update work_original_files original set blob_id = null
		   from works work
		  where original.work_id = work.id and original.blob_id = $1
		    and work.deleted_at is not null and work.recoverable_until <= $2`,
		`update work_media media set blob_id = null
		   from works work
		  where media.work_id = work.id and media.blob_id = $1
		    and work.deleted_at is not null and work.recoverable_until <= $2`,
		`update work_files file set blob_id = null
		   from works work
		  where file.work_id = work.id and file.blob_id = $1
		    and work.deleted_at is not null and work.recoverable_until <= $2`,
	}
	for _, statement := range statements {
		if _, err := tx.Exec(ctx, statement, id, now); err != nil {
			return fmt.Errorf("release expired blob reference: %w", err)
		}
	}
	_, err := tx.Exec(ctx, `
		update post_media set blob_id = null
		 where blob_id = $1
		   and not exists (select 1 from post_media_uses use where use.media_id = post_media.id)
	`, id)
	if err != nil {
		return fmt.Errorf("release an unused post picture: %w", err)
	}
	return nil
}

// Cleanup deletes what nothing refers to any more and purges the blobs a decision removes
type Cleanup struct {
	pool  *pgxpool.Pool
	store Store
	now   func() time.Time
}

func NewCleanup(pool *pgxpool.Pool, store Store) *Cleanup {
	return NewCleanupWithClock(pool, store, time.Now)
}

// NewCleanupWithClock reads the time from the given clock rather than the wall clock
func NewCleanupWithClock(pool *pgxpool.Pool, store Store, now func() time.Time) *Cleanup {
	return &Cleanup{pool: pool, store: store, now: now}
}
