package work

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/sync/errgroup"
)

var (
	ErrMediaNotFound    = errors.New("media not found")
	ErrInvalidMediaRole = errors.New("invalid media role")
	ErrSupportersOnly   = errors.New("only supporters may do this")
)

type MediaRole = mediaproc.Role

const (
	MediaAvatar    = mediaproc.Avatar
	MediaGallery   = mediaproc.Gallery
	MediaAvatarAlt = mediaproc.AvatarAlt
	MediaPackItem  = mediaproc.PackItem

	MediaDisplayCover = mediaproc.DisplayCover
)

type Media struct {
	ID               uuid.UUID
	WorkID           uuid.UUID
	Role             MediaRole
	Width            int
	Height           int
	ImageSizeVersion uint32
}

type AddMediaInput struct {
	OwnerID uuid.UUID
	WorkID  uuid.UUID
	Role    MediaRole
	File    io.Reader
}

type MediaDownload struct {
	InternalRedirect string
	MediaType        string
	Private          bool
}

type MediaRequest struct {
	MediaID   uuid.UUID
	Size      string
	Version   uint32
	ViewerID  *uuid.UUID
	Expires   string
	Signature string
}

type PreparedMedia struct {
	ID       uuid.UUID
	BlobID   uuid.UUID
	Role     MediaRole
	PartRole part.Role
	Name     string
	Look     *part.Look
	Width    int
	Height   int
	Seeded   bool
	Moves    bool

	CopiedFrom string
}

type sourceErrorReader struct {
	reader io.Reader
	err    error
}

func (r *sourceErrorReader) Read(payload []byte) (int, error) {
	count, err := r.reader.Read(payload)
	if err != nil && !errors.Is(err, io.EOF) {
		r.err = err
	}
	return count, err
}

func (s *Service) AddMedia(ctx context.Context, in AddMediaInput, candidate *Candidate) (Media, error) {
	if !in.Role.Valid() {
		return Media{}, ErrInvalidMediaRole
	}
	var frozen, supports bool
	err := s.pool.QueryRow(ctx, `
		select takedown_final, exists (select from supporters where user_id = $2 and active)
		  from works
		 where id = $1 and owner_id = $2 and deleted_at is null
	`, in.WorkID, in.OwnerID).Scan(&frozen, &supports)
	if errors.Is(err, pgx.ErrNoRows) {
		return Media{}, ErrMediaNotFound
	}
	if err != nil {
		return Media{}, fmt.Errorf("check media owner: %w", err)
	}
	if frozen {
		return Media{}, ErrWorkFrozen
	}
	if in.Role == MediaDisplayCover && !supports {
		return Media{}, ErrSupportersOnly
	}

	stored, prepared, err := s.media.Accept(ctx, in.File)
	if err != nil {
		return Media{}, err
	}
	if in.Role == MediaDisplayCover {
		if err := prepared.FitToMove(); err != nil {
			return Media{}, err
		}
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Media{}, fmt.Errorf("begin media addition: %w", err)
	}
	defer tx.Rollback(ctx)

	if err := s.EnsureAccountStorage(ctx, tx, in.OwnerID, []uuid.UUID{stored.ID}); err != nil {
		return Media{}, err
	}
	if _, err := candidate.LockDraft(ctx, tx, in.OwnerID, in.WorkID); err != nil {
		return Media{}, err
	}
	id := uuid.New()
	if err := insertWorkMedia(ctx, tx, in.WorkID, []PreparedMedia{{
		ID: id, BlobID: stored.ID, Role: in.Role, Width: prepared.Width, Height: prepared.Height, Seeded: true, Moves: prepared.Moves,
	}}); err != nil {
		return Media{}, err
	}
	switch in.Role {
	case MediaDisplayCover:
		if err := dropDisplayCover(ctx, tx, in.WorkID, id); err != nil {
			return Media{}, err
		}
	case MediaAvatar:
		if err := supersedeCoverMedia(ctx, tx, in.WorkID, id); err != nil {
			return Media{}, err
		}
		if err := setCoverMedia(ctx, tx, in.WorkID, &id); err != nil {
			return Media{}, err
		}
	case MediaAvatarAlt:
		if err := setAlternateCoverMedia(ctx, tx, in.WorkID, id); err != nil {
			return Media{}, err
		}
	}
	if err := candidate.Commit(ctx, tx, in.WorkID); err != nil {
		return Media{}, fmt.Errorf("commit media addition: %w", err)
	}
	return Media{
		ID: id, WorkID: in.WorkID, Role: in.Role,
		Width: prepared.Width, Height: prepared.Height,
		ImageSizeVersion: mediaproc.ImageSizeVersion,
	}, nil
}

func (s *Service) ListMedia(ctx context.Context, workID uuid.UUID, viewerID *uuid.UUID) ([]Media, error) {
	versionID, err := db.New(s.pool).OpenWork(ctx, db.OpenWorkParams{
		ID: uuidToPgtype(workID), ViewerID: uuidToNullable(viewerID),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("find work media: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		select media.id, media.work_id, media.role, media.width, media.height
		  from work_media media
		  join work_version_media kept on kept.media_id = media.id
		 where kept.version_id = $1 and media.role <> 'display_cover'
		 order by media.created_at, media.id
	`, versionID)
	if err != nil {
		return nil, fmt.Errorf("list work media: %w", err)
	}
	defer rows.Close()
	media := make([]Media, 0)
	for rows.Next() {
		var found Media
		var width, height pgtype.Int4
		if err := rows.Scan(
			&found.ID, &found.WorkID, &found.Role, &width, &height,
		); err != nil {
			return nil, fmt.Errorf("read work media: %w", err)
		}
		if !width.Valid || !height.Valid {
			return nil, fmt.Errorf("media %s has no native dimensions", found.ID)
		}
		found.Width = int(width.Int32)
		found.Height = int(height.Int32)
		found.ImageSizeVersion = mediaproc.ImageSizeVersion
		media = append(media, found)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list work media: %w", err)
	}
	return media, nil
}

func (s *Service) PrepareExtractedMedia(
	ctx context.Context,
	file format.Inspection,
	extracted []format.Media,
) (prepared []PreparedMedia, unopened []uint32, err error) {
	results := make([]*PreparedMedia, len(extracted))
	broken := make([]bool, len(extracted))
	group, ctx := errgroup.WithContext(ctx)
	group.SetLimit(max(1, s.upload.MediaWorkers))
	for index, item := range extracted {
		group.Go(func() error {
			role := item.Role
			if !role.Valid() {
				return fmt.Errorf("format returned media role %q: %w", item.Role, ErrInvalidMediaRole)
			}
			source, err := file.OpenImage(ctx, item.ImageID)
			if err != nil {
				if errors.Is(err, format.ErrImageUnavailable) {
					return nil
				}
				return fmt.Errorf("open extracted media: %w", err)
			}
			tracked := &sourceErrorReader{reader: source}
			stored, err := s.store.Put(ctx, tracked)
			closeErr := source.Close()
			if localImageReadFailure(tracked.err) || localImageReadFailure(closeErr) {
				return nil
			}
			if tracked.err != nil {
				return fmt.Errorf("read extracted media: %w", tracked.err)
			}
			if closeErr != nil {
				return fmt.Errorf("close extracted media: %w", closeErr)
			}
			if err != nil {
				return fmt.Errorf("store extracted media: %w", err)
			}
			image, err := s.media.Prepare(ctx, stored)
			if err != nil {
				if errors.Is(err, mediaproc.ErrUnsupportedImage) {
					broken[index] = true
					return nil
				}
				return err
			}
			results[index] = &PreparedMedia{
				ID: uuid.New(), BlobID: stored.ID, Role: role,
				PartRole: item.PartRole, Name: item.Name, Look: item.Look,
				Width: image.Width, Height: image.Height,
			}
			return nil
		})
	}
	if err := group.Wait(); err != nil {
		return nil, nil, err
	}
	prepared = make([]PreparedMedia, 0, len(results))
	for index, result := range results {
		if result != nil {
			prepared = append(prepared, *result)
		}
		if broken[index] {
			unopened = append(unopened, extracted[index].ImageID)
		}
	}
	return prepared, unopened, nil
}

func (s *Service) PrepareMedia(ctx context.Context, file io.Reader, role MediaRole) (PreparedMedia, error) {
	stored, image, err := s.media.Accept(ctx, file)
	if err != nil {
		return PreparedMedia{}, err
	}
	return PreparedMedia{
		ID: uuid.New(), BlobID: stored.ID, Role: role, Width: image.Width, Height: image.Height,
	}, nil
}

// a file downloaded here links to smaller copies of kept pictures
func (s *Service) OwnPicture(ctx context.Context, ownerID uuid.UUID, address string, role MediaRole) (*PreparedMedia, error) {
	rest, here := strings.CutPrefix(address, s.siteURL+"/media/")
	if !here {
		return nil, nil
	}
	name, _, _ := strings.Cut(rest, "/")
	id, err := uuid.Parse(name)
	if err != nil {
		return nil, nil
	}
	found := PreparedMedia{ID: uuid.New(), Role: role}
	err = s.pool.QueryRow(ctx, `
		select media.blob_id, media.width, media.height
		  from work_media media join works work on work.id = media.work_id
		 where media.id = $1 and work.owner_id = $2 and media.blob_id is not null
	`, id, ownerID).Scan(&found.BlobID, &found.Width, &found.Height)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find a picture already kept: %w", err)
	}
	return &found, nil
}

func localImageReadFailure(err error) bool {
	return err != nil && !errors.Is(err, format.ErrRangeRead) && !errors.Is(err, context.Canceled)
}

func PartsForExtractedMedia(media []PreparedMedia) []part.Part {
	grouped := make(map[part.Role][]part.ImageItem)
	order := make([]part.Role, 0, 2)
	for _, item := range media {
		if item.PartRole == "" {
			continue
		}
		if _, seen := grouped[item.PartRole]; !seen {
			order = append(order, item.PartRole)
		}
		grouped[item.PartRole] = append(grouped[item.PartRole], part.ImageItem{
			ID: part.NewItemID(), MediaID: item.ID, Name: item.Name, Look: item.Look,
		})
	}
	parts := make([]part.Part, 0, len(order))
	for _, role := range order {
		parts = append(parts, part.Part{
			ID: uuid.New(), Type: part.TypeImageSet, Role: role,
			Content: part.ImageSet{Images: grouped[role]},
		})
	}
	return parts
}

func insertWorkMedia(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	media []PreparedMedia,
) error {
	for _, item := range media {
		_, err := tx.Exec(ctx, `
			insert into work_media
			  (id, work_id, role, width, height, blob_id, is_extracted, moves, copied_from)
			values ($1, $2, $3, $4, $5, $6, $7, $8, nullif($9, '')) on conflict (id) do nothing
		`, item.ID, workID, item.Role, item.Width, item.Height, item.BlobID, !item.Seeded, item.Moves, item.CopiedFrom)
		if err != nil {
			return fmt.Errorf("record a picture: %w", err)
		}
		if _, err := tx.Exec(ctx, `
			insert into work_version_media (version_id, work_id, media_id) values (draft_of($1), $1, $2) on conflict do nothing
		`, workID, item.ID); err != nil {
			return fmt.Errorf("add a picture to the draft: %w", err)
		}
	}
	return nil
}

func (s *Service) RemoveDisplayCover(ctx context.Context, ownerID, workID uuid.UUID, candidate *Candidate) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin display cover removal: %w", err)
	}
	defer tx.Rollback(ctx)
	if _, err := candidate.LockDraft(ctx, tx, ownerID, workID); err != nil {
		return err
	}
	if err := dropDisplayCover(ctx, tx, workID, uuid.Nil); err != nil {
		return err
	}
	return candidate.Commit(ctx, tx, workID)
}

func dropDisplayCover(ctx context.Context, tx pgx.Tx, workID, keep uuid.UUID) error {
	if _, err := tx.Exec(ctx, `
		delete from work_version_media kept using work_media media
		 where kept.version_id = draft_of($1) and media.id = kept.media_id
		   and media.id <> $2 and media.role = 'display_cover'
	`, workID, keep); err != nil {
		return fmt.Errorf("drop a display cover: %w", err)
	}
	return nil
}

// supersedeCoverMedia retires the picture a new display picture replaces.
func supersedeCoverMedia(ctx context.Context, tx pgx.Tx, workID, keep uuid.UUID) error {
	if _, err := tx.Exec(ctx, `
		delete from work_version_media kept using work_media media
		 where kept.version_id = draft_of($1) and media.id = kept.media_id
		   and media.id <> $2 and media.role = 'avatar'
	`, workID, keep); err != nil {
		return fmt.Errorf("supersede cover media: %w", err)
	}
	return nil
}

func supersedeExtractedMedia(ctx context.Context, tx pgx.Tx, workID uuid.UUID) error {
	if _, err := tx.Exec(ctx, `
		delete from work_version_media kept using work_media media
		 where kept.version_id = draft_of($1) and media.id = kept.media_id and media.is_extracted
	`, workID); err != nil {
		return fmt.Errorf("supersede extracted media: %w", err)
	}
	return nil
}

func MediaUploadFailure(err error) format.FailureReason {
	switch {
	case errors.Is(err, mediaproc.ErrImageTooLarge):
		return format.FailureSafetyViolation
	case errors.Is(err, mediaproc.ErrUnsupportedImage):
		return format.FailureMalformedInput
	default:
		return format.FailureInternal
	}
}

func (s *Service) ImageSize(ctx context.Context, in MediaRequest) (MediaDownload, error) {
	_, ordinary := mediaproc.ImageSizeByName(in.Size)
	_, composed := mediaproc.LinkCardByName(in.Size)
	moving := in.Size == mediaproc.Moving
	if (!ordinary && !composed && !moving) || !mediaproc.KnownVersion(in.Version) {
		return MediaDownload{}, ErrMediaNotFound
	}
	var blobID uuid.UUID
	var digestBytes []byte
	var private, owner, draft, hidden bool
	err := s.pool.QueryRow(ctx, `
		select media.blob_id, blob.sha256,
		       work.lifecycle = 'draft' or not exists (
		           select 1 from work_version_media recorded
		           join work_versions version on version.id = recorded.version_id
		           where recorded.work_id = work.id and recorded.media_id = media.id
		             and version.number is not null and version.withdrawn_at is null
		       ), coalesce(work.owner_id = $2, false), work.lifecycle = 'draft',
		       work.taken_down_at is not null or work.deleted_at is not null or not seen.shown
		  from work_media media
		  join works work on work.id = media.work_id
		  join blobs blob on blob.id = media.blob_id
		 cross join lateral (
		       select media.role <> 'display_cover'
		              or exists (select from display_covers cover where cover.media_id = media.id and cover.shown) as shown
		 ) seen
		 where media.id = $1
		   and (not $3 or media.role = 'display_cover' and media.moves)
		   and (work.deleted_at is null and (work.taken_down_at is null and seen.shown or work.owner_id = $2) or reads_taken_down($2))
	`, in.MediaID, in.ViewerID, moving).Scan(&blobID, &digestBytes, &private, &owner, &draft, &hidden)
	if errors.Is(err, pgx.ErrNoRows) {
		return MediaDownload{}, ErrMediaNotFound
	}
	if err != nil {
		return MediaDownload{}, fmt.Errorf("find media: %w", err)
	}
	if private {
		path := imagePath(in.MediaID, strings.TrimSuffix(in.Size, blurredSuffix), in.Version)
		if (!draft && !owner) || !s.signer.Valid(path, in.Expires, in.Signature, s.now()) {
			return MediaDownload{}, ErrMediaNotFound
		}
	}
	if len(digestBytes) != sha256.Size {
		return MediaDownload{}, fmt.Errorf("media blob has a %d-byte digest", len(digestBytes))
	}
	var digest [sha256.Size]byte
	copy(digest[:], digestBytes)
	redirect, mediaType, err := s.media.Serve(ctx, blobID, digest, in.Size)
	if err != nil {
		return MediaDownload{}, err
	}
	return MediaDownload{
		InternalRedirect: redirect,
		MediaType:        mediaType,
		Private:          private || hidden,
	}, nil
}

const blurredSuffix = "_blurred"

func imagePath(mediaID uuid.UUID, size string, version uint32) string {
	return fmt.Sprintf("/media/%s/%s/%d", mediaID, size, version)
}

// one signature opens the picture both blurred and clear
func (s *Service) ImageAddress(mediaID uuid.UUID, size string, blurred, private bool) string {
	plain := imagePath(mediaID, size, mediaproc.ImageSizeVersion)
	address := plain
	if private {
		address = s.signer.Sign(plain, s.now())
	}
	if blurred {
		address = strings.Replace(address, plain, imagePath(mediaID, size+blurredSuffix, mediaproc.ImageSizeVersion), 1)
	}
	return address
}

// ExportMediaURL is the full address a written file or a connected app fetches a picture from
func (s *Service) ExportMediaURL(mediaID uuid.UUID, private bool) string {
	return s.siteURL + s.ImageAddress(mediaID, "detail", false, private)
}
