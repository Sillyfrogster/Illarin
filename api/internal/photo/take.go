package photo

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"time"

	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	checkEvery = 10 * time.Second
	restAfter  = time.Minute
	maxTries   = 3
)

type WriteTheme func(ctx context.Context, work uuid.UUID, format string) ([]byte, error)

type Service struct {
	pool   *pgxpool.Pool
	store  storage.Store
	images *mediaproc.Library
	camera *container
	write  WriteTheme
}

// an empty socket takes no new photos
func NewService(pool *pgxpool.Pool, store storage.Store, images *mediaproc.Library, socket string, write WriteTheme) *Service {
	s := &Service{pool: pool, store: store, images: images, write: write}
	if socket != "" {
		s.camera = newContainer(socket)
	}
	return s
}

// page is empty when no single theme is at fault
type Report func(page string, err error)

func (s *Service) Run(ctx context.Context, report Report) {
	if s.camera == nil {
		return
	}
	for ctx.Err() == nil {
		wait := checkEvery
		took, err := s.TakeNext(ctx)
		switch {
		case err != nil && ctx.Err() == nil:
			page := ""
			if took != uuid.Nil {
				page = "/a/" + took.String()
			}
			report(page, err)
			if !errors.Is(err, ErrRefused) {
				wait = restAfter
			}
		case took != uuid.Nil:
			continue
		}
		select {
		case <-ctx.Done():
		case <-time.After(wait):
		}
	}
}

type wanted struct {
	Work    uuid.UUID
	Version uuid.UUID
	Format  string
	App     string
	Running string
}

// uuid.Nil means no theme is waiting
func (s *Service) TakeNext(ctx context.Context) (uuid.UUID, error) {
	apps, err := s.camera.apps(ctx)
	if err != nil {
		return uuid.Nil, err
	}
	next, err := s.claim(ctx, apps)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, s.dropOutdated(ctx)
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("find a theme to photograph: %w", err)
	}
	return next.Work, s.photograph(ctx, next)
}

// a theme that crashes the container still uses up a try
func (s *Service) claim(ctx context.Context, apps map[string]string) (wanted, error) {
	var next wanted
	err := s.pool.QueryRow(ctx, `
		with running as (
			select 'theme_' || app as format, app, version from jsonb_each_text($1) as one (app, version)
		), waiting as (
			select work.id, work.version_id, running.format, running.app, running.version,
			       tried.version_id is not distinct from work.version_id
			           and tried.app_version = running.version as again
			  from linked_works work
			  join lateral (
			      select * from running
			       where work.formats @> jsonb_build_array(jsonb_build_object('format', running.format))
			       order by running.app limit 1
			  ) running on true
			  left join theme_photo_tries tried on tried.work_id = work.id
			 where work.type = 'theme'
			   and (tried.work_id is null
			        or tried.version_id <> work.version_id
			        or tried.app_version <> running.version
			        or not tried.taken and tried.tries < $2 and tried.tried_at < now() - interval '10 minutes')
			 order by tried.version_id is not distinct from work.version_id, tried.tried_at nulls first, work.updated_at
			 limit 1
		)
		insert into theme_photo_tries (work_id, version_id, app_version, tries, tried_at)
		select id, version_id, version, 1, now() from waiting
		on conflict (work_id) do update
		   set version_id = excluded.version_id, app_version = excluded.app_version, tried_at = now(), taken = false,
		       tries = case when (select again from waiting) then theme_photo_tries.tries + 1 else 1 end
		returning work_id, version_id, (select format from waiting), (select app from waiting), app_version
	`, apps, maxTries).Scan(&next.Work, &next.Version, &next.Format, &next.App, &next.Running)
	return next, err
}

func (s *Service) photograph(ctx context.Context, next wanted) error {
	theme, err := s.write(ctx, next.Work, next.Format)
	if err != nil {
		return fmt.Errorf("write a theme to photograph: %w", err)
	}
	shots, err := s.camera.take(ctx, next.App, theme)
	if err != nil {
		return err
	}
	kept := make([]stored, 0, len(shots))
	for _, shot := range shots {
		blob, picture, err := s.images.Accept(ctx, bytes.NewReader(shot.Image))
		if err != nil {
			return fmt.Errorf("keep a theme photo: %w", err)
		}
		kept = append(kept, stored{shot, blob.ID, picture.Width, picture.Height})
	}
	return s.replace(ctx, next, kept)
}

type stored struct {
	Shot
	blob          uuid.UUID
	width, height int
}

func (s *Service) replace(ctx context.Context, next wanted, photos []stored) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin keeping theme photos: %w", err)
	}
	defer tx.Rollback(ctx)
	var published *uuid.UUID
	err = tx.QueryRow(ctx, `select published_version_id from works where id = $1 for update`, next.Work).Scan(&published)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("check which version the photos show: %w", err)
	}
	if published == nil || *published != next.Version {
		return nil
	}
	if _, err := tx.Exec(ctx, `delete from theme_photos where work_id = $1`, next.Work); err != nil {
		return fmt.Errorf("drop earlier theme photos: %w", err)
	}
	for _, one := range photos {
		if _, err := tx.Exec(ctx, `
			insert into theme_photos (id, work_id, version_id, screen, device, mode, blob_id, width, height)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		`, uuid.New(), next.Work, next.Version, one.Screen, one.Device, one.Mode, one.blob, one.width, one.height); err != nil {
			return fmt.Errorf("keep a theme photo: %w", err)
		}
	}
	if _, err := tx.Exec(ctx, `update theme_photo_tries set taken = true where work_id = $1`, next.Work); err != nil {
		return fmt.Errorf("record that a theme was photographed: %w", err)
	}
	return tx.Commit(ctx)
}

// earlier photos stay up until the last try fails
func (s *Service) dropOutdated(ctx context.Context) error {
	_, err := s.pool.Exec(ctx, `
		delete from theme_photos photo using theme_photo_tries tried
		 where tried.work_id = photo.work_id and photo.version_id <> tried.version_id
		   and not tried.taken and tried.tries >= $1 and tried.tried_at < now() - interval '10 minutes'
	`, maxTries)
	if err != nil {
		return fmt.Errorf("drop outdated theme photos: %w", err)
	}
	return nil
}
