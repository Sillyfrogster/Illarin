package staff

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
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
	var version uuid.UUID
	var file File
	err = tx.QueryRow(ctx, `
		select type, version_id, look from shown_works where id = $1 and lifecycle = 'published'
	`, id).Scan(&kind, &version, &file.Look)
	if errors.Is(err, pgx.ErrNoRows) {
		return File{}, ErrWorkNotFound
	}
	if err != nil {
		return File{}, fmt.Errorf("read the work of a file: %w", err)
	}
	parts, err := part.Read(ctx, tx, version)
	if err != nil {
		return File{}, err
	}
	if file.Parts, err = part.ServeParts(kind, parts); err != nil {
		return File{}, err
	}
	if file.Unseen, err = unseen(ctx, tx, version); err != nil {
		return File{}, err
	}
	rows, err := tx.Query(ctx, `
		select media.id, media.moves and media.role = 'display_cover' from work_media media join work_version_media kept on kept.media_id = media.id
		 where kept.version_id = $1 and media.blob_id is not null and media.width is not null
		 order by media.created_at, media.id
	`, version)
	if err != nil {
		return File{}, fmt.Errorf("read the pictures of a file: %w", err)
	}
	file.Pictures, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (FilePicture, error) {
		var picture uuid.UUID
		var moves bool
		err := row.Scan(&picture, &moves)
		detail := "detail"
		if moves {
			detail = mediaproc.Moving
		}
		return FilePicture{
			Thumb:  s.works.ImageAddress(picture, "thumb", false, false),
			Detail: s.works.ImageAddress(picture, detail, false, false),
		}, err
	})
	if err != nil {
		return File{}, fmt.Errorf("read the pictures of a file: %w", err)
	}
	return file, nil
}

// what a file keeps beside a private prompt is left out, since it may repeat the prompt
func unseen(ctx context.Context, tx pgx.Tx, version uuid.UUID) ([]FileText, error) {
	rows, err := tx.Query(ctx, `
		select kept.namespace, kept.payload
		  from work_kept_data kept join work_versions version on version.id = kept.version_id
		 where kept.version_id = $1
		   and not exists (select from work_private_prompts secret
		                    where secret.version_id in ($1, working_of(version.work_id), shown_of(version.work_id))
		                      and secret.prompt_id = kept.owner_id)
		 order by kept.owner_type, kept.namespace, kept.owner_id
	`, version)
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
		api.Fail(c, err, "The file didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, file)
}
