package page

import (
	"context"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Service) displayCover(ctx context.Context, tx pgx.Tx, version uuid.UUID, blurred, private bool) (*DisplayCover, error) {
	var id uuid.UUID
	var cover DisplayCover
	var moves, shown bool
	err := tx.QueryRow(ctx, `
		select media_id, width, height, moves, shown from display_covers where version_id = $1
	`, version).Scan(&id, &cover.Width, &cover.Height, &moves, &shown)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read a display cover: %w", err)
	}
	cover.Paused = !shown
	cover.DetailUrl = s.works.ImageAddress(id, "detail", blurred, private)
	cover.MediumUrl = s.works.ImageAddress(id, "medium", blurred, private)
	cover.ThumbUrl = s.works.ImageAddress(id, "thumb", blurred, private)
	if moves {
		cover.MovingUrl = s.works.ImageAddress(id, mediaproc.Moving, blurred, private)
	}
	return &cover, nil
}

func (s *Service) addPictures(ctx context.Context, q db.DBTX, items []BrowseItem, preference work.NSFWPreference) error {
	if err := s.wearDisplayCovers(ctx, q, items, preference); err != nil {
		return err
	}
	return s.addThemePhotos(ctx, q, items, preference)
}

func (s *Service) wearDisplayCovers(ctx context.Context, q db.DBTX, items []BrowseItem, preference work.NSFWPreference) error {
	if len(items) == 0 {
		return nil
	}
	at := make(map[uuid.UUID]*BrowseItem, len(items))
	ids := make([]uuid.UUID, 0, len(items))
	for i := range items {
		at[items[i].ID] = &items[i]
		ids = append(ids, items[i].ID)
	}
	rows, err := q.Query(ctx, `
		select work.id, work.lifecycle = 'draft', cover.media_id, cover.width, cover.height, cover.moves
		  from shown_works work join display_covers cover on cover.version_id = work.version_id
		 where work.id = any($1) and cover.shown
	`, ids)
	if err != nil {
		return fmt.Errorf("read display covers: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, media uuid.UUID
		var draft, moves bool
		var cover Cover
		if err := rows.Scan(&id, &draft, &media, &cover.Width, &cover.Height, &moves); err != nil {
			return fmt.Errorf("read a display cover: %w", err)
		}
		item := at[id]
		blurred := preference != work.NSFWShown && item.IsNSFW != nil && *item.IsNSFW
		cover.URL = s.works.ImageAddress(media, "grid", blurred, draft)
		if moves && !blurred {
			cover.MovingURL = s.works.ImageAddress(media, mediaproc.Moving, false, draft)
		}
		if item.Cover != nil {
			cover.Own = item.Cover.Own
		}
		item.Cover = &cover
	}
	return rows.Err()
}
