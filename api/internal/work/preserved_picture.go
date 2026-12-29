package work

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"image"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type PreservedPicture struct {
	Name          string
	Digest        string
	MediaID       *uuid.UUID
	Width, Height int
}

// most pictures state their size in the first 48 KB
const pictureHeadBytes = 48 << 10

func (s *Service) preservedPictures(ctx context.Context, workID uuid.UUID) (map[string]*PreservedPicture, error) {
	rows, err := s.pool.Query(ctx, `
		with file as materialized (
			select namespace, payload->>'bytes' as encoded
			  from work_kept_data
			 where version_id = working_of($1) and owner_type = $2 and starts_with(namespace, $3)
		), hashed as materialized (
			select namespace, left(encoded, $4) as head, sha256(decode(encoded, 'base64')) as digest from file
		)
		select namespace, head, encode(digest, 'hex'), (
		       select media.id from work_media media
		         join work_version_media kept on kept.media_id = media.id
		         join blobs blob on blob.id = media.blob_id
		        where kept.version_id = working_of($1) and media.role = 'gallery'
		          and not media.is_extracted and blob.sha256 = digest
		        order by media.created_at, media.id limit 1)
		  from hashed
	`, workID, string(format.OwnerWork), character.MemberNamespace, base64.StdEncoding.EncodedLen(pictureHeadBytes))
	if err != nil {
		return nil, fmt.Errorf("read the pictures in the file: %w", err)
	}
	defer rows.Close()
	found := make(map[string]*PreservedPicture)
	for rows.Next() {
		var namespace, encoded string
		var one PreservedPicture
		if err := rows.Scan(&namespace, &encoded, &one.Digest, &one.MediaID); err != nil {
			return nil, fmt.Errorf("read the pictures in the file: %w", err)
		}
		head, err := base64.StdEncoding.DecodeString(encoded)
		if err != nil || !mediaproc.IsPicture(head) {
			continue
		}
		if size, _, err := image.DecodeConfig(bytes.NewReader(head)); err == nil {
			one.Width, one.Height = size.Width, size.Height
		}
		found[namespace] = &one
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read the pictures in the file: %w", err)
	}
	if len(found) == 0 {
		return nil, nil
	}
	return found, s.namePictures(ctx, workID, found)
}

func (s *Service) namePictures(ctx context.Context, workID uuid.UUID, pictures map[string]*PreservedPicture) error {
	rows, err := s.pool.Query(ctx, `
		select owner_type, owner_id, namespace, payload from work_kept_data
		 where version_id = working_of($1) and owner_type = $2 and not starts_with(namespace, $3)
	`, workID, string(format.OwnerWork), character.MemberNamespace)
	if err != nil {
		return fmt.Errorf("read the names of pictures: %w", err)
	}
	kept, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (format.Remainder, error) {
		var one format.Remainder
		err := row.Scan(&one.Owner, &one.OwnerID, &one.Namespace, &one.Payload)
		return one, err
	})
	if err != nil {
		return fmt.Errorf("read the names of pictures: %w", err)
	}
	names := character.PictureNames(kept)
	for namespace, picture := range pictures {
		picture.Name = names[strings.TrimPrefix(namespace, character.MemberNamespace)]
	}
	return nil
}

func (s *Service) preservedPicture(ctx context.Context, ownerID, workID uuid.UUID, namespace string) ([]byte, error) {
	var payload []byte
	err := s.pool.QueryRow(ctx, `
		select kept.payload
		  from work_kept_data kept join works work on work.id = $1
		 where kept.version_id = working_of($1) and kept.owner_type = $3 and kept.namespace = $4
		   and work.owner_id = $2 and work.deleted_at is null
	`, workID, ownerID, string(format.OwnerWork), namespace).Scan(&payload)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrMediaNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("read a picture in the file: %w", err)
	}
	data, readable := character.ArchivedMember(payload)
	if !readable || !mediaproc.IsPicture(data) {
		return nil, ErrMediaNotFound
	}
	return data, nil
}

func (s *Service) PreservedPictureThumb(ctx context.Context, ownerID, workID uuid.UUID, namespace string) ([]byte, error) {
	data, err := s.preservedPicture(ctx, ownerID, workID, namespace)
	if err != nil {
		return nil, err
	}
	return s.media.Render(ctx, bytes.NewReader(data), "grid")
}

// the archive keeps its own copy of the picture
func (s *Service) AddPreservedPicture(
	ctx context.Context, ownerID, workID uuid.UUID, namespace string, candidate *Candidate,
) (Media, error) {
	data, err := s.preservedPicture(ctx, ownerID, workID, namespace)
	if err != nil {
		return Media{}, err
	}
	return s.AddMedia(ctx, AddMediaInput{
		OwnerID: ownerID, WorkID: workID, Role: MediaGallery, File: bytes.NewReader(data),
	}, candidate)
}
