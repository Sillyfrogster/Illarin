package staff

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// File reads what a published work holds, hidden extras included and private prompts left out
func (s *Service) File(ctx context.Context, id uuid.UUID) (File, error) {
	tx, err := s.works.BeginReadSnapshot(ctx)
	if err != nil {
		return File{}, fmt.Errorf("begin reading a file: %w", err)
	}
	defer tx.Rollback(ctx)
	var kind string
	err = tx.QueryRow(ctx, `select type from works where id = $1 and lifecycle = 'published'`, id).Scan(&kind)
	if errors.Is(err, pgx.ErrNoRows) {
		return File{}, ErrWorkNotFound
	}
	if err != nil {
		return File{}, fmt.Errorf("read the work of a file: %w", err)
	}
	blocks, err := block.Read(ctx, tx, id)
	if err != nil {
		return File{}, err
	}
	if err := private.ApplyPublishedPolicy(ctx, tx, id, blocks); err != nil {
		return File{}, err
	}
	var file File
	if file.Blocks, err = block.ToBlocks(kind, blocks); err != nil {
		return File{}, err
	}
	if file.Unseen, err = unseen(ctx, tx, id); err != nil {
		return File{}, err
	}
	rows, err := tx.Query(ctx, `
		select id from work_media
		 where work_id = $1 and is_current and blob_id is not null and width is not null order by created_at, id
	`, id)
	if err != nil {
		return File{}, fmt.Errorf("read the pictures of a file: %w", err)
	}
	file.Pictures, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (FilePicture, error) {
		var picture uuid.UUID
		err := row.Scan(&picture)
		return FilePicture{
			Thumb:  s.works.ImageAddress(picture, "thumb", false, false),
			Detail: s.works.ImageAddress(picture, "detail", false, false),
		}, err
	})
	if err != nil {
		return File{}, fmt.Errorf("read the pictures of a file: %w", err)
	}
	return file, nil
}

// what a file keeps beside a private prompt is left out, since it may repeat the prompt
func unseen(ctx context.Context, tx pgx.Tx, id uuid.UUID) ([]FileText, error) {
	rows, err := tx.Query(ctx, `
		select kept.namespace, kept.payload from work_preserved_data kept
		 where kept.work_id = $1
		   and not exists (select from private_prompts secret where secret.work_id = $1 and secret.owner_id = kept.owner_id)
		 order by kept.owner_type, kept.namespace, kept.id
	`, id)
	if err != nil {
		return nil, fmt.Errorf("read what a page does not show: %w", err)
	}
	defer rows.Close()
	found := []FileText{}
	for rows.Next() {
		var name string
		var payload []byte
		if err := rows.Scan(&name, &payload); err != nil {
			return nil, fmt.Errorf("read what a page does not show: %w", err)
		}
		var value any
		if err := json.Unmarshal(payload, &value); err != nil {
			return nil, fmt.Errorf("decode what a page does not show: %w", err)
		}
		if held(value) {
			text, err := json.MarshalIndent(value, "", "  ")
			if err != nil {
				return nil, fmt.Errorf("write out what a page does not show: %w", err)
			}
			found = append(found, FileText{Name: strings.ReplaceAll(name, "_", " "), Text: string(text)})
		}
	}
	return found, rows.Err()
}

// held reports whether any text is written in a value, so that empty settings are not listed
func held(value any) bool {
	switch one := value.(type) {
	case string:
		return strings.TrimSpace(one) != ""
	case []any:
		for _, inner := range one {
			if held(inner) {
				return true
			}
		}
	case map[string]any:
		for _, inner := range one {
			if held(inner) {
				return true
			}
		}
	}
	return false
}

func (h *Handlers) GetFile(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	if _, ok := api.Staff(c, "read a reported file"); !ok {
		return
	}
	file, err := h.staff.File(c.Request.Context(), id)
	if errors.Is(err, ErrWorkNotFound) {
		api.Refuse(c, http.StatusNotFound, "That work is gone.")
		return
	}
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not read the file.")
		return
	}
	c.JSON(http.StatusOK, file)
}
