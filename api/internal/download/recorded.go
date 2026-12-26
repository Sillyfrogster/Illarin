package download

import (
	"context"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// OpenRecordedExport writes one recorded version through the current writer for the format.
func (s *Service) OpenRecordedExport(
	ctx context.Context,
	workID uuid.UUID,
	viewerID *uuid.UUID,
	number int,
	formatID string,
	gallery *GallerySelection,
) (Export, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return Export{}, fmt.Errorf("begin recorded export snapshot: %w", err)
	}
	defer tx.Rollback(ctx)

	subject, hasPrivatePrompts, err := s.recordedExportSubject(ctx, tx, workID, viewerID, number)
	if err != nil {
		return Export{}, err
	}
	if hasPrivatePrompts {
		return Export{}, ErrPrivatePrompts
	}
	subject.gallery = gallery
	module, known := s.reg.ByID(formatID)
	writer, writes := module.(format.Writer)
	if !known || !writes || !offersFormat(s.reg.OfferedFormats(subject.capability()), formatID) {
		return Export{}, ErrFormatNotOffered
	}
	written, err := s.writeExport(ctx, tx, subject, writer)
	if err != nil {
		return Export{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Export{}, fmt.Errorf("finish recorded export snapshot: %w", err)
	}
	return subject.export(written, formatID, module.Declaration().Label, viewerID), nil
}

// RecordedDownloads lists the formats and media available for a historical download.
type RecordedDownloads struct {
	Version           work.Version
	Type              string
	HasPrivatePrompts bool
	Downloads         []format.Offered
	AppFormats        []format.AppFormat
	Blocks            []block.Block
	Media             []work.DetailImage
}

// RecordedDownloads reads a historical version's download choices under the current private prompts.
func (s *Service) RecordedDownloads(
	ctx context.Context,
	workID uuid.UUID,
	viewerID *uuid.UUID,
	number int,
	preference work.NSFWPreference,
) (RecordedDownloads, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return RecordedDownloads{}, fmt.Errorf("begin recorded downloads snapshot: %w", err)
	}
	defer tx.Rollback(ctx)

	subject, hasPrivatePrompts, err := s.recordedExportSubject(ctx, tx, workID, viewerID, number)
	if err != nil {
		return RecordedDownloads{}, err
	}
	offered := RecordedDownloads{
		Version: subject.version.Version, Type: subject.workType, HasPrivatePrompts: hasPrivatePrompts,
		Downloads: []format.Offered{}, AppFormats: []format.AppFormat{}, Blocks: []block.Block{},
	}
	if !hasPrivatePrompts {
		offered.Downloads = s.reg.OfferedFormats(subject.capability())
		offered.AppFormats = format.AppFormats(offered.Downloads, s.reg)
		offered.Blocks = subject.blocks
	}
	offered.Media, err = s.recordedPictures(ctx, tx, subject, preference)
	if err != nil {
		return RecordedDownloads{}, err
	}
	return offered, nil
}

func (s *Service) recordedPictures(
	ctx context.Context,
	tx pgx.Tx,
	subject exportSubject,
	preference work.NSFWPreference,
) ([]work.DetailImage, error) {
	var flagged *bool
	if err := tx.QueryRow(ctx,
		`select is_nsfw from shown_works where id = $1`, subject.workID).Scan(&flagged); err != nil {
		return nil, fmt.Errorf("read the work to address its pictures: %w", err)
	}
	blurred := flagged != nil && *flagged && preference != work.NSFWShown
	rows, err := tx.Query(ctx, `
		select media.id, media.role, media.width, media.height, blob.byte_size
		  from work_version_media kept
		  join work_media media on media.id = kept.media_id
		  join blobs blob on blob.id = media.blob_id
		 where kept.version_id = $1
		   and media.width is not null and media.height is not null
		 order by (media.id = $2) desc,
		          case media.role
		            when 'avatar' then 1
		            when 'avatar_alt' then 2
		            when 'gallery' then 3
		            when 'expression' then 4
		            when 'pack_item' then 5
		            else 6
		          end,
		          media.created_at desc, media.id desc
	`, subject.version.ID, subject.cover)
	if err != nil {
		return nil, fmt.Errorf("list the pictures a version recorded: %w", err)
	}
	defer rows.Close()
	pictures := make([]work.DetailImage, 0)
	for rows.Next() {
		var picture work.DetailImage
		var width, height *int32
		if err := rows.Scan(&picture.ID, &picture.Role, &width, &height, &picture.Bytes); err != nil {
			return nil, fmt.Errorf("read a picture a version recorded: %w", err)
		}
		picture.Width, picture.Height = int(*width), int(*height)
		picture.IsCover = subject.cover != nil && *subject.cover == picture.ID
		picture.DetailURL = s.works.ImageAddress(picture.ID, "detail", blurred, false)
		picture.MediumURL = s.works.ImageAddress(picture.ID, "medium", blurred, false)
		picture.ThumbURL = s.works.ImageAddress(picture.ID, "thumb", blurred, false)
		pictures = append(pictures, picture)
	}
	return pictures, rows.Err()
}

// recordedExportSubject loads a historical version under current access and private prompts.
func (s *Service) recordedExportSubject(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	viewerID *uuid.UUID,
	number int,
) (exportSubject, bool, error) {
	read := func(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (work.FullVersion, error) {
		return work.ReadVersion(ctx, tx, workID, number)
	}
	subject, err := s.exportSubject(ctx, tx, workID, viewerID, read, false)
	if err != nil {
		return exportSubject{}, false, err
	}
	version := &subject.version
	if version.WithdrawnAt != nil && (viewerID == nil || subject.ownerID == nil || *viewerID != *subject.ownerID) {
		return exportSubject{}, false, work.ErrNotFound
	}
	if err := private.RestorePrompts(ctx, tx, version.ID, subject.blocks); err != nil {
		return exportSubject{}, false, err
	}
	if _, err := private.ApplyRecordedPolicy(ctx, tx, workID, &version.ID, subject.blocks); err != nil {
		return exportSubject{}, false, err
	}
	apps, err := private.Apps(ctx, tx, workID)
	if err != nil {
		return exportSubject{}, false, err
	}
	subject.versionNumber = &version.Number
	subject.older = true
	return subject, len(apps) > 0 || private.HasPromptFragments(subject.blocks), nil
}
