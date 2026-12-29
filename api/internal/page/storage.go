package page

import (
	"context"
	"fmt"
	"math"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (h *Handlers) GetAccountStorage(c *gin.Context) {
	owner, ok := api.SignedIn(c, "seeing your storage")
	if !ok {
		return
	}
	preference, ok := ReaderNSFWPreference(c, h.accounts, nil)
	if !ok {
		return
	}
	found, err := h.works.AccountStorage(c.Request.Context(), owner.ID, preference)
	if err != nil {
		api.Fail(c, err, "Your storage didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (s *Service) AccountStorage(ctx context.Context, owner uuid.UUID, preference work.NSFWPreference) (AccountStorage, error) {
	limit, err := s.works.StorageCap(ctx, s.pool, owner)
	if err != nil {
		return AccountStorage{}, err
	}
	held, err := s.works.StorageByWork(ctx, owner)
	if err != nil {
		return AccountStorage{}, err
	}
	shown := AccountStorage{Works: make([]StorageWork, 0, len(held))}
	if limit != math.MaxInt64 {
		shown.LimitBytes = &limit
	}
	ids := make([]uuid.UUID, 0, len(held))
	for _, one := range held {
		shown.UsedBytes += one.Bytes
		if one.WorkID != nil {
			ids = append(ids, *one.WorkID)
			shown.Works = append(shown.Works, StorageWork{
				Id: *one.WorkID, Bytes: one.Bytes, Pictures: one.Pictures, Files: one.Files,
			})
		}
	}
	items, err := s.storedItems(ctx, ids, preference)
	if err != nil {
		return AccountStorage{}, err
	}
	for i := range shown.Works {
		one := &shown.Works[i]
		item := items[one.Id]
		one.Name, one.Type, one.Cover, one.RecoverableUntil = item.Name, item.Type, item.Cover, item.RecoverableUntil
	}
	return shown, nil
}

// the media route refuses pictures of deleted works
func (s *Service) storedItems(ctx context.Context, ids []uuid.UUID, preference work.NSFWPreference) (map[uuid.UUID]StorageWork, error) {
	rows, err := s.pool.Query(ctx, `
		select work.id, work.name, work.type, cover.id, coalesce(cover.width, 0), coalesce(cover.height, 0),
		       coalesce(work.is_nsfw, false), work.lifecycle = 'draft',
		       case when work.deleted_at is not null then work.recoverable_until end
		  from shown_works work left join work_media cover on cover.id = work.cover_media_id
		 where work.id = any($1)
	`, ids)
	if err != nil {
		return nil, fmt.Errorf("read the works in an account's storage: %w", err)
	}
	found := make(map[uuid.UUID]StorageWork, len(ids))
	var one StorageWork
	var cover *uuid.UUID
	var width, height int
	var adult, draft bool
	_, err = pgx.ForEachRow(rows, []any{
		&one.Id, &one.Name, &one.Type, &cover, &width, &height, &adult, &draft, &one.RecoverableUntil,
	}, func() error {
		one.Cover = nil
		if cover != nil && width > 0 && height > 0 && one.RecoverableUntil == nil {
			blurred := adult && preference != work.NSFWShown
			one.Cover = &StorageCover{
				Url:      s.works.ImageAddress(*cover, "grid", blurred, draft),
				ThumbUrl: s.works.ImageAddress(*cover, "thumb", blurred, draft),
				Width:    width, Height: height,
			}
		}
		found[one.Id] = one
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("read the works in an account's storage: %w", err)
	}
	return found, nil
}
