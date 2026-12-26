package work

import (
	"context"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// a receiver who owns the work gets their latest edits, and anyone else gets what is published
func (s *Service) SendableWork(
	ctx context.Context,
	q db.DBTX,
	workID uuid.UUID,
	receiverID uuid.UUID,
) (connect.Sendable, error) {
	owned, err := OwnsWork(ctx, q, workID, receiverID)
	if err != nil {
		return connect.Sendable{}, err
	}
	from := `linked_works`
	if owned {
		from = `drafted_works`
	}
	var found connect.Sendable
	var published bool
	var versionID uuid.UUID
	var originalFileID, coverID *uuid.UUID
	var stored []byte
	err = q.QueryRow(ctx, `
		select work.version_id, work.type, work.name, coalesce(published.number, 1), work.lifecycle = 'published',
		       work.original_file_id, work.cover_media_id, work.formats
		  from `+from+` work
		  left join work_versions published on published.id = work.published_version_id
		 where work.id = $1 and work.deleted_at is null and work.taken_down_at is null
	`, workID).Scan(
		&versionID, &found.Type, &found.Name, &found.VersionNumber, &published, &originalFileID, &coverID, &stored)
	if errors.Is(err, pgx.ErrNoRows) {
		return connect.Sendable{}, connect.ErrNotSendable
	}
	if err != nil {
		return connect.Sendable{}, fmt.Errorf("read the work to send: %w", err)
	}
	found.HasOriginal = originalFileID != nil && published

	offered, err := summary.Offered(stored)
	if err != nil {
		return connect.Sendable{}, err
	}
	found.Formats = make([]connect.SendFormat, 0, len(offered))
	for _, one := range offered {
		found.Formats = append(found.Formats, connect.SendFormat{Format: one.Format, Label: one.Label})
	}
	blocks, err := block.Read(ctx, q, versionID)
	if err != nil {
		return connect.Sendable{}, err
	}
	apps, err := private.Apps(ctx, q, workID)
	if err != nil {
		return connect.Sendable{}, err
	}
	if len(apps) == 0 && !owned {
		if err := private.ApplyPublishedPolicy(ctx, q, workID, blocks); err != nil {
			return connect.Sendable{}, err
		}
		if private.HasPromptFragments(blocks) {
			return connect.Sendable{}, connect.ErrNotSendable
		}
	}
	if len(apps) > 0 {
		found.HasOriginal = false
		filtered := make([]connect.SendFormat, 0, len(found.Formats))
		for _, one := range found.Formats {
			if private.AllowsFormat(s.reg, apps, one.Format) {
				filtered = append(filtered, one)
			}
		}
		found.Formats = filtered
	}
	found.Pictures, err = s.sendPictures(ctx, q, versionID, coverID, blocks)
	if err != nil {
		return connect.Sendable{}, err
	}
	found.InstallCapabilities = format.InstallCapabilities(found.Type, formatIDs(found.Formats))
	return found, nil
}

func formatIDs(offered []connect.SendFormat) []string {
	ids := make([]string, 0, len(offered))
	for _, one := range offered {
		ids = append(ids, one.Format)
	}
	return ids
}

// a deleted work still counts as owned
func OwnsWork(ctx context.Context, q db.DBTX, workID, accountID uuid.UUID) (bool, error) {
	var owned bool
	if err := q.QueryRow(ctx,
		`select exists (select 1 from works where id = $1 and owner_id = $2)`,
		workID, accountID,
	).Scan(&owned); err != nil {
		return false, fmt.Errorf("read who owns a work: %w", err)
	}
	return owned, nil
}

func (s *Service) sendPictures(
	ctx context.Context,
	q db.DBTX,
	versionID uuid.UUID,
	coverID *uuid.UUID,
	blocks []block.Block,
) ([]connect.SendPicture, error) {
	leftBehind := galleryImagesLeftBehind(blocks)
	rows, err := q.Query(ctx, `
		select media.id, media.role
		  from work_media media join work_version_media kept on kept.media_id = media.id
		 where kept.version_id = $1
		   and media.blob_id is not null
		   and media.role <> 'notes'
		 order by media.created_at desc, media.id desc
	`, versionID)
	if err != nil {
		return nil, fmt.Errorf("list the pictures to send: %w", err)
	}
	defer rows.Close()
	pictures := make([]connect.SendPicture, 0)
	for rows.Next() {
		var picture connect.SendPicture
		if err := rows.Scan(&picture.MediaID, &picture.Role); err != nil {
			return nil, fmt.Errorf("read a picture to send: %w", err)
		}
		if leftBehind[picture.MediaID] {
			continue
		}
		picture.IsCover = coverID != nil && *coverID == picture.MediaID
		picture.URL = s.ExportMediaURL(picture.MediaID, true)
		pictures = append(pictures, picture)
	}
	return pictures, rows.Err()
}

// galleryImagesLeftBehind names the gallery images the creator keeps out of downloads.
func galleryImagesLeftBehind(blocks []block.Block) map[uuid.UUID]bool {
	leftBehind := make(map[uuid.UUID]bool)
	for _, holder := range blocks {
		for _, element := range holder.Elements {
			set, isSet := element.Content.(block.ImageSet)
			if !isSet || element.Role != block.RoleGallery {
				continue
			}
			for _, image := range set.Images {
				if image.OmitFromDownloads {
					leftBehind[image.MediaID] = true
				}
			}
		}
	}
	return leftBehind
}

func (s *Service) SignedURL(path string) string {
	return s.siteURL + s.signer.Sign(path, s.now())
}

func (s *Service) ValidSignature(path, expires, signature string) bool {
	return s.signer.Valid(path, expires, signature, s.now())
}
