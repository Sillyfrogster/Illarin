package photo

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"

	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// the photo as taken, larger than any of the image sizes
const Full = "full"

var ErrNotFound = errors.New("no such theme photo")

func (s *Service) ImageSize(ctx context.Context, id uuid.UUID, size string, version uint32, viewer *uuid.UUID) (redirect, mediaType string, private bool, err error) {
	if _, known := mediaproc.ImageSizeByName(size); (!known && size != Full) || !mediaproc.KnownVersion(version) {
		return "", "", false, ErrNotFound
	}
	var blob uuid.UUID
	var digest []byte
	err = s.pool.QueryRow(ctx, `
		select photo.blob_id, blob.sha256, work.taken_down_at is not null or work.deleted_at is not null
		  from theme_photos photo
		  join works work on work.id = photo.work_id
		  join blobs blob on blob.id = photo.blob_id
		 where photo.id = $1
		   and (work.deleted_at is null and (work.taken_down_at is null or work.owner_id = $2) or reads_taken_down($2))
	`, id, viewer).Scan(&blob, &digest, &private)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", false, ErrNotFound
	}
	if err != nil {
		return "", "", false, fmt.Errorf("find a theme photo: %w", err)
	}
	if size == Full {
		redirect, err = s.store.InternalRedirect(ctx, blob)
		return redirect, "image/webp", private, err
	}
	redirect, mediaType, err = s.images.Serve(ctx, blob, [sha256.Size]byte(digest), size)
	return redirect, mediaType, private, err
}
