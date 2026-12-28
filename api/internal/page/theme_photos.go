package page

import (
	"context"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format/theme"
	"github.com/Sillyfrogster/Illarin/api/internal/photo"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Service) themePhotos(ctx context.Context, tx pgx.Tx, id uuid.UUID, blurred bool) ([]ThemePhoto, error) {
	rows, err := tx.Query(ctx, `
		select id, screen, device, mode, width, height from theme_photos where work_id = $1 order by screen, device, mode
	`, id)
	if err != nil {
		return nil, fmt.Errorf("read theme photos: %w", err)
	}
	photos, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ThemePhoto, error) {
		var id uuid.UUID
		var one ThemePhoto
		err := row.Scan(&id, &one.Screen, &one.Device, &one.Mode, &one.Width, &one.Height)
		return s.addressed(one, id, blurred), err
	})
	if err != nil {
		return nil, fmt.Errorf("read theme photos: %w", err)
	}
	return photos, nil
}

func (s *Service) addressed(one ThemePhoto, id uuid.UUID, blurred bool) ThemePhoto {
	full := photo.Full
	if blurred {
		full = "detail"
	}
	one.FullUrl = s.works.ImageAddress(id, full, blurred, false)
	one.MediumUrl = s.works.ImageAddress(id, "medium", blurred, false)
	one.SmallUrl = s.works.ImageAddress(id, "grid", blurred, false)
	return one
}

// dark photos come first unless the creator hid either
func (s *Service) addThemePhotos(ctx context.Context, q db.DBTX, items []BrowseItem, preference work.NSFWPreference) error {
	at := make(map[uuid.UUID]*BrowseItem)
	var ids []uuid.UUID
	for i := range items {
		if items[i].Type == theme.Type {
			at[items[i].ID] = &items[i]
			ids = append(ids, items[i].ID)
		}
	}
	if len(ids) == 0 {
		return nil
	}
	rows, err := q.Query(ctx, `
		select distinct on (photo.work_id, device) photo.work_id, photo.id, screen, device, mode, width, height
		  from theme_photos photo join shown_works work on work.id = photo.work_id
		 where photo.work_id = any($1) and screen = 'chat'
		   and not coalesce(work.look -> 'hidden' ?| array['shot-chat-desktop-' || mode, 'shot-chat-phone-' || mode], false)
		 order by photo.work_id, device, mode
	`, ids)
	if err != nil {
		return fmt.Errorf("read theme photos: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var workID, id uuid.UUID
		var one ThemePhoto
		if err := rows.Scan(&workID, &id, &one.Screen, &one.Device, &one.Mode, &one.Width, &one.Height); err != nil {
			return fmt.Errorf("read a theme photo: %w", err)
		}
		item := at[workID]
		blurred := preference != work.NSFWShown && item.IsNSFW != nil && *item.IsNSFW
		item.Photos = append(item.Photos, s.addressed(one, id, blurred))
	}
	return rows.Err()
}
