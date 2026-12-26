package upload

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"golang.org/x/sync/errgroup"
)

const (
	linkedPictureBytes = 20 << 20
	linkedPictureTime  = 3 * time.Minute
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
	return &picture, nil
}

func withoutField(rows []format.Remainder, linked format.LinkedPicture) []format.Remainder {
	kept := make([]format.Remainder, 0, len(rows))
	for _, row := range rows {
		if row.Owner == format.OwnerItem && row.OwnerID == linked.ItemID {
			fields := make(map[string]json.RawMessage)
			if json.Unmarshal(row.Payload, &fields) == nil {
				delete(fields, linked.Field)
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
