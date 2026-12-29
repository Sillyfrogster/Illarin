package upload

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type ShownAVIF struct {
	Works, Pictures, Unopened int
}

// readers see these pictures only after the owner publishes
func (s *Service) ShowKeptAVIF(ctx context.Context) (ShownAVIF, error) {
	var done ShownAVIF
	rows, err := s.pool.Query(ctx, `
		select id from works
		 where type = $1 and owner_id is not null and deleted_at is null and not takedown_final
		   and exists (select from work_kept_data kept
		                where kept.version_id = working_of(works.id) and kept.namespace ilike $2)
		 order by created_at, id
	`, character.Type, character.MemberNamespace+"%.avif")
	if err != nil {
		return done, fmt.Errorf("list the works with kept AVIF pictures: %w", err)
	}
	listed, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return done, fmt.Errorf("list the works with kept AVIF pictures: %w", err)
	}
	for at, id := range listed {
		if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
			return s.showKeptAVIF(ctx, tx, id, &done)
		}); err != nil {
			return done, fmt.Errorf("work %d of %d with kept AVIF pictures, oldest first: %w", at+1, len(listed), err)
		}
	}
	return done, nil
}

func (s *Service) showKeptAVIF(ctx context.Context, tx pgx.Tx, workID uuid.UUID, done *ShownAVIF) error {
	if _, err := tx.Exec(ctx, `select from works where id = $1 for update`, workID); err != nil {
		return fmt.Errorf("lock the work: %w", err)
	}
	working, err := work.ReadWorking(ctx, tx, workID)
	if err != nil {
		return err
	}
	var pictures []work.PreparedMedia
	var namespaces []string
	for _, kept := range character.KeptAVIF(asRemainder(working.Preserved), working.Metadata.Cover != nil) {
		picture, err := s.works.PrepareMedia(ctx, bytes.NewReader(kept.Bytes), kept.Role)
		if errors.Is(err, mediaproc.ErrUnsupportedImage) || errors.Is(err, mediaproc.ErrImageTooLarge) {
			done.Unopened++
			continue
		}
		if err != nil {
			return err
		}
		picture.PartRole, picture.Name = kept.PartRole, kept.Name
		pictures = append(pictures, picture)
		namespaces = append(namespaces, kept.Namespace)
	}
	if len(pictures) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `select start_draft($1)`, workID); err != nil {
		return fmt.Errorf("start a draft: %w", err)
	}
	draft, err := work.ReadWorking(ctx, tx, workID)
	if err != nil {
		return err
	}
	parts := withPictures(draft.Parts, work.PartsForExtractedMedia(pictures))
	if err := saveInPlace(ctx, tx, workID, draft.ID, parts, pictures); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		delete from work_kept_data where version_id = $1 and owner_type = $2 and namespace = any($3)
	`, draft.ID, string(format.OwnerWork), namespaces); err != nil {
		return fmt.Errorf("drop the kept copies of pictures: %w", err)
	}
	for _, picture := range pictures {
		if picture.Role != work.MediaAvatar {
			continue
		}
		if _, err := tx.Exec(ctx, `update work_versions set cover_media_id = $2 where id = $1`,
			draft.ID, picture.ID); err != nil {
			return fmt.Errorf("set the cover: %w", err)
		}
	}
	if err := summary.Write(ctx, tx, s.reg, workID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		update works set drafted_changes_version = drafted_changes_version + 1 where id = $1
	`, workID); err != nil {
		return fmt.Errorf("mark the drafted changes as changed: %w", err)
	}
	done.Works++
	done.Pictures += len(pictures)
	return nil
}

func withPictures(parts, arriving []part.Part) []part.Part {
	for _, one := range arriving {
		at := slices.IndexFunc(parts, func(held part.Part) bool { return held.Role == one.Role })
		if at < 0 {
			parts = append(parts, one)
			continue
		}
		held, _ := parts[at].Content.(part.ImageSet)
		added, _ := one.Content.(part.ImageSet)
		held.Images = append(held.Images, added.Images...)
		parts[at].Content = held
	}
	return parts
}
