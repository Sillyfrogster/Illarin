package work

import (
	"context"
	"errors"
	"fmt"
	"io"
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
		LeaseDuration: 15 * time.Minute, // ponytail: fixed lease; renew it if imports run longer.
		RetryBase:     time.Second,
		MaxAttempts:   3,
		MediaWorkers:  2,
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
	capBytes := s.upload.AccountStorageCapBytes
	if capBytes <= 0 || len(candidates) == 0 {
		return nil
	}
	var supports bool
	if err := tx.QueryRow(ctx, `
		select exists (select from supporters where supporters.user_id = users.id and active) from users where id = $1 for update
	`, ownerID).Scan(&supports); err != nil {
		return fmt.Errorf("lock account storage: %w", err)
	}
	if supports {
		capBytes = max(capBytes, s.upload.SupporterStorageCapBytes)
	}
	var usedBytes, additionalBytes int64
	err := tx.QueryRow(ctx, `
		with account_blobs as (
			select operation.blob_id
			  from upload_operations operation
			 where operation.owner_id = $1
			   and operation.blob_id is not null
			   and operation.status in ('pending', 'processing')
			union
			select original.blob_id
			  from work_original_files original
			  join works work on work.id = original.work_id
			 where work.owner_id = $1
			   and original.blob_id is not null
			   and (work.deleted_at is null or work.recoverable_until > $3)
			union
			select media.blob_id
			  from work_media media
			  join works work on work.id = media.work_id
			 where work.owner_id = $1
			   and media.blob_id is not null
			   and (work.deleted_at is null or work.recoverable_until > $3)
			union
			select file.blob_id
			  from work_files file
			  join works work on work.id = file.work_id
			 where work.owner_id = $1
			   and file.blob_id is not null
			   and (work.deleted_at is null or work.recoverable_until > $3)
		), candidate_blobs as (
			select distinct unnest($2::uuid[]) as blob_id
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
	`, ownerID, candidates, s.now()).Scan(&usedBytes, &additionalBytes)
	if err != nil {
		return fmt.Errorf("measure account storage: %w", err)
	}
	if additionalBytes > 0 && (additionalBytes > capBytes || usedBytes > capBytes-additionalBytes) {
		return ErrStorageCap
	}
	return nil
}

func (s *Service) OpenSource(ctx context.Context, workID uuid.UUID) (io.ReadCloser, error) {
	location, err := LocateOriginalFile(ctx, s.pool, workID, nil)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("find the original file: %w", err)
	}

	rc, err := s.store.Open(ctx, location.BlobID)
	if err != nil {
		return nil, fmt.Errorf("open stored file: %w", err)
	}
	return rc, nil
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
