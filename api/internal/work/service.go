package work

import (
	"context"
	"errors"
	"fmt"
	"math"
	"runtime"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNotFound          = errors.New("work not found")
	ErrInvalidVisibility = errors.New("invalid visibility state")
	ErrWorkFrozen        = errors.New("work is frozen")
	ErrStorageCap        = errors.New("account storage cap exceeded")
	ErrWorkIsDraft       = errors.New("the work is still a draft")
)

type Service struct {
	pool    *pgxpool.Pool
	reg     *format.Registry
	store   storage.Store
	media   *mediaproc.Library
	upload  UploadSettings
	signer  api.URLSigner
	now     func() time.Time
	siteURL string
}

func (s *Service) SiteURL() string { return s.siteURL }

// BeginReadSnapshot reads everything as it was at one moment
func (s *Service) BeginReadSnapshot(ctx context.Context) (pgx.Tx, error) {
	return s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
}

type UploadSettings struct {
	ProbeLimits              format.Limits
	LeaseDuration            time.Duration
	RetryBase                time.Duration
	MaxAttempts              int
	MediaWorkers             int
	AccountStorageCapBytes   int64
	SupporterStorageCapBytes int64
}

type MediaProcessor = mediaproc.Renderer

func DefaultUploadSettings() UploadSettings {
	return UploadSettings{
		ProbeLimits:   format.DefaultLimits(),
		LeaseDuration: 15 * time.Minute,
		RetryBase:     time.Second,
		MaxAttempts:   3,
		MediaWorkers:  min(max(2, runtime.NumCPU()), 6),
	}
}

func NewService(pool *pgxpool.Pool, reg *format.Registry, store storage.Store) *Service {
	return NewServiceWithUploadSettings(pool, reg, store, DefaultUploadSettings())
}

func NewServiceForSite(
	pool *pgxpool.Pool,
	reg *format.Registry,
	store storage.Store,
	limits format.Limits,
	siteURL string,
	accountStorageCapBytes, supporterStorageCapBytes int64,
) *Service {
	settings := DefaultUploadSettings()
	settings.ProbeLimits = limits
	settings.AccountStorageCapBytes = accountStorageCapBytes
	settings.SupporterStorageCapBytes = supporterStorageCapBytes
	service := NewServiceWithUploadSettings(pool, reg, store, settings)
	service.siteURL = strings.TrimRight(siteURL, "/")
	return service
}

func NewServiceWithUploadSettings(
	pool *pgxpool.Pool,
	reg *format.Registry,
	store storage.Store,
	settings UploadSettings,
) *Service {
	return NewServiceWithMediaProcessor(
		pool, reg, store, settings,
		mediaproc.NewProcessor(mediaproc.DefaultLimits()),
	)
}

// NewServiceWithClock reads the time from the given clock rather than the wall clock
func NewServiceWithClock(
	pool *pgxpool.Pool,
	reg *format.Registry,
	store storage.Store,
	now func() time.Time,
) *Service {
	service := NewService(pool, reg, store)
	service.now = now
	return service
}

func NewServiceWithMediaProcessor(
	pool *pgxpool.Pool,
	reg *format.Registry,
	store storage.Store,
	settings UploadSettings,
	processor MediaProcessor,
) *Service {
	workers := settings.MediaWorkers
	if workers < 1 {
		workers = 1
	}
	return &Service{
		pool: pool, reg: reg, store: store,
		media:  mediaproc.NewLibrary(store, processor, workers),
		upload: settings, signer: api.NewURLSigner(), now: time.Now,
	}
}

func (s *Service) EnsureAccountStorage(
	ctx context.Context,
	tx pgx.Tx,
	ownerID uuid.UUID,
	candidates []uuid.UUID,
) error {
	if s.upload.AccountStorageCapBytes <= 0 || len(candidates) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `select from users where id = $1 for update`, ownerID); err != nil {
		return fmt.Errorf("lock account storage: %w", err)
	}
	capBytes, err := s.StorageCap(ctx, tx, ownerID)
	if err != nil {
		return err
	}
	usedBytes, additionalBytes, err := s.storageUse(ctx, tx, ownerID, candidates)
	if err != nil {
		return err
	}
	if additionalBytes > 0 && (additionalBytes > capBytes || usedBytes > capBytes-additionalBytes) {
		return ErrStorageCap
	}
	return nil
}

func (s *Service) StorageCap(ctx context.Context, q db.DBTX, ownerID uuid.UUID) (int64, error) {
	capBytes := s.upload.AccountStorageCapBytes
	if capBytes <= 0 {
		return math.MaxInt64, nil
	}
	var supports bool
	if err := q.QueryRow(ctx, `
		select exists (select from supporters where user_id = $1 and active)
	`, ownerID).Scan(&supports); err != nil {
		return 0, fmt.Errorf("read the account's storage cap: %w", err)
	}
	if supports {
		capBytes = max(capBytes, s.upload.SupporterStorageCapBytes)
	}
	return capBytes, nil
}

func (s *Service) StorageLeft(ctx context.Context, ownerID uuid.UUID) (int64, error) {
	capBytes, err := s.StorageCap(ctx, s.pool, ownerID)
	if err != nil {
		return 0, err
	}
	usedBytes, _, err := s.storageUse(ctx, s.pool, ownerID, []uuid.UUID{})
	return max(0, capBytes-usedBytes), err
}

// a file waiting to be read belongs to no work yet
const accountFiles = `
	select operation.blob_id, null::uuid as work_id, false as picture
	  from upload_operations operation
	 where operation.owner_id = $1
	   and operation.blob_id is not null
	   and operation.status in ('pending', 'processing')
	union all
	select original.blob_id, work.id, false
	  from work_original_files original
	  join works work on work.id = original.work_id
	 where work.owner_id = $1
	   and original.blob_id is not null
	   and (work.deleted_at is null or work.recoverable_until > $2)
	union all
	select media.blob_id, work.id, true
	  from work_media media
	  join works work on work.id = media.work_id
	 where work.owner_id = $1
	   and media.blob_id is not null
	   and (work.deleted_at is null or work.recoverable_until > $2)
	union all
	select file.blob_id, work.id, false
	  from work_files file
	  join works work on work.id = file.work_id
	 where work.owner_id = $1
	   and file.blob_id is not null
	   and (work.deleted_at is null or work.recoverable_until > $2)
`

func (s *Service) storageUse(
	ctx context.Context, q db.DBTX, ownerID uuid.UUID, candidates []uuid.UUID,
) (usedBytes, additionalBytes int64, err error) {
	err = q.QueryRow(ctx, `
		with account_blobs as (
			select distinct blob_id from (`+accountFiles+`) held
		), candidate_blobs as (
			select distinct unnest($3::uuid[]) as blob_id
		)
		select
			coalesce((
				select sum(blob.byte_size)
				  from account_blobs account_blob
				  join blobs blob on blob.id = account_blob.blob_id
			), 0),
			coalesce((
				select sum(blob.byte_size)
				  from candidate_blobs candidate
				  join blobs blob on blob.id = candidate.blob_id
				 where not exists (
					select 1 from account_blobs account_blob
					 where account_blob.blob_id = candidate.blob_id
				 )
			), 0)
	`, ownerID, s.now(), candidates).Scan(&usedBytes, &additionalBytes)
	if err != nil {
		return 0, 0, fmt.Errorf("measure account storage: %w", err)
	}
	return usedBytes, additionalBytes, nil
}

// WorkID is nil for files still being read
type WorkStorage struct {
	WorkID   *uuid.UUID
	Bytes    int64
	Pictures int
	Files    int
}

// a file two works share is counted for one of them
func (s *Service) StorageByWork(ctx context.Context, ownerID uuid.UUID) ([]WorkStorage, error) {
	rows, err := s.pool.Query(ctx, `
		select held.work_id, sum(blob.byte_size)::bigint,
		       (count(*) filter (where held.picture))::int, (count(*) filter (where not held.picture))::int
		  from (
			select distinct on (blob_id) blob_id, work_id, picture
			  from (`+accountFiles+`) every
			 order by blob_id, work_id, picture desc
		  ) held
		  join blobs blob on blob.id = held.blob_id
		 group by held.work_id
		 order by 2 desc, 1
	`, ownerID, s.now())
	if err != nil {
		return nil, fmt.Errorf("measure each work's storage: %w", err)
	}
	works, err := pgx.CollectRows(rows, pgx.RowToStructByPos[WorkStorage])
	if err != nil {
		return nil, fmt.Errorf("measure each work's storage: %w", err)
	}
	return works, nil
}

func (s *Service) Now() time.Time {
	return s.now()
}
func WorkByID(ctx context.Context, q db.DBTX, id uuid.UUID) (Work, error) {
	row, err := db.New(q).WorkByID(ctx, uuidToPgtype(id))
	if err != nil {
		return Work{}, fmt.Errorf("read work: %w", err)
	}
	return Work{
		ID: uuidFromPgtype(row.ID), Type: row.Type, Format: row.Format,
		OriginalFormat: textToPointer(row.OriginalFormat), WorkVersion: row.WorkVersion,
		CreditedAuthor: row.CreditedAuthor, Nickname: row.Nickname,
		Name: row.Name, Blurb: row.Blurb, Tags: row.Tags,
		IsNSFW: &row.IsNsfw, Visibility: Visibility(row.Visibility), Lifecycle: Lifecycle(row.Lifecycle),
		OriginalFileID: uuidFromPgtype(row.OriginalFileID),
		CreatedAt:      timeFromPgtype(row.CreatedAt),
	}, nil
}

// missingWork says the work is gone in this package's words
func missingWork(err error) error {
	if errors.Is(err, summary.ErrNotFound) {
		return ErrNotFound
	}
	return err
}

func (s *Service) Registry() *format.Registry {
	return s.reg
}

func (s *Service) Store() storage.Store {
	return s.store
}

func (s *Service) UploadSettings() UploadSettings {
	return s.upload
}

func (s *Service) Pool() *pgxpool.Pool {
	return s.pool
}
