package upload

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"golang.org/x/sync/errgroup"
)

const (
	linkedPictureBytes = 20 << 20
	linkedPictureTime  = time.Minute
	linkedAtOnce       = 4
)

type PictureReader func(ctx context.Context, address string, limit int64) ([]byte, string, error)

// a picture that can't be read stays a link
func (s *Service) copyLinkedPictures(ctx context.Context, ownerID uuid.UUID, read preparedImport) (preparedImport, error) {
	places := make(map[string]int)
	var addresses []string
	for _, linked := range read.Parsed.LinkedPictures {
		if _, seen := places[linked.Address]; !seen {
			places[linked.Address] = len(addresses)
			addresses = append(addresses, linked.Address)
		}
	}
	if len(addresses) == 0 {
		return read, nil
	}
	copied := make([]*work.PreparedMedia, len(addresses))
	group, working := errgroup.WithContext(ctx)
	group.SetLimit(linkedAtOnce)
	reading, stop := context.WithTimeout(working, linkedPictureTime)
	defer stop()
	for place, address := range addresses {
		group.Go(func() error {
			picture, err := s.linkedPicture(working, reading, ownerID, address)
			copied[place] = picture
			return err
		})
	}
	if err := group.Wait(); err != nil {
		return preparedImport{}, err
	}
	taken := make(map[uuid.UUID]uuid.UUID)
	for _, linked := range read.Parsed.LinkedPictures {
		if picture := copied[places[linked.Address]]; picture != nil {
			taken[linked.ItemID] = picture.ID
			read.Parsed.Remainder = withoutField(read.Parsed.Remainder, linked)
		}
	}
	for _, picture := range copied {
		if picture != nil {
			read.Media = append(read.Media, *picture)
		}
	}
	for _, element := range read.Parts {
		list, ok := element.Content.(part.RecordList)
		if !ok {
			continue
		}
		for at := range list.Records {
			if id, has := taken[list.Records[at].ID]; has {
				list.Records[at].AvatarURL = &id
			}
		}
	}
	return read, nil
}

func (s *Service) linkedPicture(ctx, reading context.Context, ownerID uuid.UUID, address string) (*work.PreparedMedia, error) {
	if own, err := s.works.OwnPicture(ctx, ownerID, address, work.MediaPackItem); err != nil || own != nil {
		return own, err
	}
	body, _, err := s.pictures(reading, address, linkedPictureBytes)
	if err != nil {
		return nil, ctx.Err()
	}
	picture, err := s.works.PrepareMedia(ctx, bytes.NewReader(body), work.MediaPackItem)
	if errors.Is(err, mediaproc.ErrUnsupportedImage) || errors.Is(err, mediaproc.ErrImageTooLarge) || errors.Is(err, storage.ErrTombstoned) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("copy a linked picture: %w", err)
	}
	picture.CopiedFrom = address
	return &picture, nil
}

func withoutField(rows []format.Remainder, linked format.LinkedPicture) []format.Remainder {
	kept := make([]format.Remainder, 0, len(rows))
	for _, row := range rows {
		if row.Owner == format.OwnerItem && row.OwnerID == linked.ItemID {
			fields := make(map[string]json.RawMessage)
			if json.Unmarshal(row.Payload, &fields) == nil {
				delete(fields, linked.KeptField)
				if len(fields) == 0 {
					continue
				}
				if payload, err := json.Marshal(fields); err == nil {
					row.Payload = payload
				}
			}
		}
		kept = append(kept, row)
	}
	return kept
}

// a dead link doesn't mean the creator removed the picture
func keepUnreadPictures(ctx context.Context, tx pgx.Tx, existing []part.Part, prepared preparedUpload) (preparedUpload, error) {
	held := make(map[uuid.UUID]uuid.UUID)
	for _, one := range existing {
		if list, ok := one.Content.(part.RecordList); ok {
			for _, record := range list.Records {
				if record.AvatarURL != nil {
					held[record.ID] = *record.AvatarURL
				}
			}
		}
	}
	for _, one := range prepared.Parts {
		list, ok := one.Content.(part.RecordList)
		if !ok {
			continue
		}
		for at := range list.Records {
			record := &list.Records[at]
			id, had := held[record.ID]
			link := linkOf(prepared.Remainder, record.ID)
			if !had || record.AvatarURL != nil || link == "" {
				continue
			}
			picture := work.PreparedMedia{ID: id, Role: work.MediaPackItem, CopiedFrom: link}
			err := tx.QueryRow(ctx, `
				select blob_id, width, height from work_media
				 where id = $1 and is_extracted and blob_id is not null and copied_from = $2
			`, id, link).Scan(&picture.BlobID, &picture.Width, &picture.Height)
			if errors.Is(err, pgx.ErrNoRows) {
				continue
			}
			if err != nil {
				return preparedUpload{}, fmt.Errorf("keep a picture whose link died: %w", err)
			}
			record.AvatarURL = &id
			prepared.Remainder = withoutField(prepared.Remainder, format.LinkedPicture{ItemID: record.ID, KeptField: pictureLink})
			if !slices.ContainsFunc(prepared.Media, func(media work.PreparedMedia) bool { return media.ID == id }) {
				prepared.Media = append(prepared.Media, picture)
			}
		}
	}
	return prepared, nil
}

func linkOf(rows []format.Remainder, id uuid.UUID) string {
	for _, row := range rows {
		if row.Owner == format.OwnerItem && row.OwnerID == id {
			var address string
			if json.Unmarshal(keys.Object(row.Payload)[pictureLink], &address) == nil {
				return address
			}
		}
	}
	return ""
}
