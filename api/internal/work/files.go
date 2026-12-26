package work

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type KeptFile struct {
	ID        uuid.UUID
	BlobID    uuid.UUID
	MediaType string
	Bytes     int64
}

// TakeFiles gives the same file in a work the same id, so an unchanged theme still compares equal
func (s *Service) TakeFiles(ctx context.Context, workID uuid.UUID, blocks []block.Block) ([]KeptFile, error) {
	var kept []KeptFile
	store := func(mediaType string, data []byte) (uuid.UUID, error) {
		stored, err := s.store.Put(ctx, bytes.NewReader(data))
		if err != nil {
			return uuid.Nil, fmt.Errorf("store a theme file: %w", err)
		}
		id := uuid.NewSHA1(workID, append(stored.Digest[:], mediaType...))
		kept = append(kept, KeptFile{ID: id, BlobID: stored.ID, MediaType: mediaType, Bytes: stored.ByteSize})
		return id, nil
	}
	for i := range blocks {
		for j, element := range blocks[i].Elements {
			styles, ok := element.Content.(block.StylesheetSet)
			if !ok {
				continue
			}
			taken, err := styles.TakeFiles(store)
			if err != nil {
				return nil, err
			}
			blocks[i].Elements[j].Content = taken
		}
	}
	return kept, nil
}

func (s *Service) KeepFiles(ctx context.Context, tx pgx.Tx, workID uuid.UUID, files []KeptFile) error {
	for _, file := range files {
		if _, err := tx.Exec(ctx, `
			insert into work_files (id, work_id, blob_id, media_type, byte_size) values ($1, $2, $3, $4, $5)
			on conflict (id) do nothing
		`, file.ID, workID, file.BlobID, file.MediaType, file.Bytes); err != nil {
			return fmt.Errorf("record a theme file: %w", err)
		}
	}
	return nil
}

func (s *Service) PutFiles(ctx context.Context, q db.DBTX, workID uuid.UUID, elements []block.Element) error {
	open := func(id uuid.UUID) ([]byte, bool, error) {
		var blobID uuid.UUID
		err := q.QueryRow(ctx,
			`select blob_id from work_files where id = $1 and work_id = $2 and blob_id is not null`, id, workID).Scan(&blobID)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, false, nil
		}
		if err != nil {
			return nil, false, fmt.Errorf("find a theme file: %w", err)
		}
		opened, err := s.store.Open(ctx, blobID)
		if err != nil {
			return nil, false, fmt.Errorf("open a theme file: %w", err)
		}
		defer opened.Close()
		data, err := io.ReadAll(opened)
		return data, err == nil, err
	}
	for i, element := range elements {
		styles, ok := element.Content.(block.StylesheetSet)
		if !ok {
			continue
		}
		whole, err := styles.PutFiles(open)
		if err != nil {
			return err
		}
		elements[i].Content = whole
	}
	return nil
}

type ServedFile struct {
	InternalRedirect string
	MediaType        string
	Shown            bool
}

// File finds one a published version of an open work uses, or any for the owner and staff
func (s *Service) File(ctx context.Context, id uuid.UUID, viewerID *uuid.UUID) (ServedFile, error) {
	var found ServedFile
	var blobID uuid.UUID
	err := s.pool.QueryRow(ctx, `
		select file.blob_id, file.media_type, shown.open
		  from work_files file
		  join works work on work.id = file.work_id
		 cross join lateral (
			select exists (select from linked_works where id = work.id)
			   and exists (select from work_parts part join work_versions version on version.id = part.version_id
			                where version.work_id = work.id and version.number is not null
			                  and version.withdrawn_at is null and part.files @> array[file.id]) as open
		 ) shown
		 where file.id = $1 and file.blob_id is not null
		   and (shown.open or work.deleted_at is null and work.owner_id = $2
		        or work.lifecycle = 'published' and reads_taken_down($2))
	`, id, viewerID).Scan(&blobID, &found.MediaType, &found.Shown)
	if errors.Is(err, pgx.ErrNoRows) {
		return ServedFile{}, ErrMediaNotFound
	}
	if err != nil {
		return ServedFile{}, fmt.Errorf("find a theme file: %w", err)
	}
	found.InternalRedirect, err = s.store.InternalRedirect(ctx, blobID)
	return found, err
}
