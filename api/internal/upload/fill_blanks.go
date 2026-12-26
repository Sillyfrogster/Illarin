package upload

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/book"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const pictureLink = "avatarUrl"

type Filled struct {
	Versions, Names, Switches, Scripts, Pictures, Skipped int
}

type blankFiller struct {
	uploads  *Service
	offline  bool
	workID   uuid.UUID
	ownerID  uuid.UUID
	pictures map[string]*work.PreparedMedia
	done     *Filled
}

// a work without an uploaded file fills blanks from its kept data
func (s *Service) FillBlanks(ctx context.Context, offline bool) (Filled, error) {
	var done Filled
	type imported struct {
		ID      uuid.UUID
		OwnerID *uuid.UUID
	}
	rows, err := s.pool.Query(ctx, `
		select id, owner_id from works
		 where exists (select from work_versions where work_id = works.id and original_format = $1)
		 order by created_at, id
	`, format.OriginalFormatV1)
	if err != nil {
		return done, fmt.Errorf("list the works without a file: %w", err)
	}
	listed, err := pgx.CollectRows(rows, pgx.RowToStructByPos[imported])
	if err != nil {
		return done, fmt.Errorf("list the works without a file: %w", err)
	}
	for at, one := range listed {
		filler := blankFiller{
			uploads: s, offline: offline, workID: one.ID, done: &done,
			pictures: make(map[string]*work.PreparedMedia),
		}
		if one.OwnerID != nil {
			filler.ownerID = *one.OwnerID
		}
		if err := inPlace(ctx, s.pool, one.ID, filler.fillWork); err != nil {
			return done, fmt.Errorf("work %d of %d without a file, oldest first: %w", at+1, len(listed), err)
		}
	}
	return done, nil
}

func (f *blankFiller) fillWork(ctx context.Context, tx pgx.Tx) error {
	versions, err := versionsWhere(ctx, tx, f.workID, `original_format = $2`, format.OriginalFormatV1)
	if err != nil {
		return err
	}
	for _, version := range versions {
		if err := f.fillVersion(ctx, tx, version); err != nil {
			return err
		}
	}
	return nil
}

func (f *blankFiller) fillVersion(ctx context.Context, tx pgx.Tx, version work.FullVersion) error {
	parts, kept := version.Parts, asRemainder(version.Preserved)
	filled := f.fillEntries(parts, kept)
	pictures, unlinked, err := f.fillPictures(ctx, parts, kept)
	if err != nil {
		return err
	}
	if len(pictures) > 0 {
		filled = true
		if err := replaceKept(ctx, tx, f.workID, version.ID, kept, unlinked); err != nil {
			return err
		}
	}
	if version.Type == character.Type {
		scripts, before, after := f.fillScripts(parts, kept)
		if scripts != nil {
			filled, parts = true, append(parts, *scripts)
			if err := replaceKept(ctx, tx, f.workID, version.ID, before, after); err != nil {
				return err
			}
		}
	}
	if !filled {
		return nil
	}
	f.done.Versions++
	return saveInPlace(ctx, tx, f.workID, version.ID, parts, pictures)
}

func (f *blankFiller) fillEntries(parts []part.Part, kept []format.Remainder) bool {
	held := make(map[uuid.UUID]json.RawMessage)
	for _, row := range kept {
		if row.Owner == format.OwnerItem {
			held[row.OwnerID] = row.Payload
		}
	}
	names, switches := f.done.Names, f.done.Switches
	for _, one := range parts {
		table, ok := one.Content.(part.EntryTable)
		if !ok {
			continue
		}
		for at := range table.Entries {
			entry := &table.Entries[at]
			payload, has := held[entry.ID]
			if !has {
				continue
			}
			read, _ := book.Read(book.Card, []json.RawMessage{payload})
			if entry.Name == "" && read[0].Name != "" {
				entry.Name = read[0].Name
				f.done.Names++
			}
			was := entry.Recursion
			entry.Recursion.Exclude = was.Exclude || read[0].Recursion.Exclude
			entry.Recursion.Prevent = was.Prevent || read[0].Recursion.Prevent
			entry.Recursion.DelayUntil = was.DelayUntil || read[0].Recursion.DelayUntil
			if entry.Recursion != was {
				f.done.Switches++
			}
		}
	}
	return f.done.Names > names || f.done.Switches > switches
}

// a work's versions share ids
func (f *blankFiller) fillScripts(
	parts []part.Part, kept []format.Remainder,
) (scripts *part.Part, before, after []format.Remainder) {
	if slices.ContainsFunc(parts, func(one part.Part) bool { return one.Role == part.RoleRegexScripts }) {
		return nil, nil, nil
	}
	list, after := character.StoredScripts(kept)
	if len(list) == 0 {
		return nil, nil, nil
	}
	for _, row := range kept {
		if row.Owner == format.OwnerWork && (row.Namespace == cardScripts || row.Namespace == cardModules) {
			before = append(before, row)
		}
	}
	for at := range list {
		steady := uuid.NewSHA1(f.workID, fmt.Appendf(nil, "script %d", at))
		for row := range after {
			if after[row].OwnerID == list[at].ID {
				after[row].OwnerID = steady
			}
		}
		list[at].ID = steady
	}
	made := part.Part{
		ID: uuid.NewSHA1(f.workID, []byte(part.RoleRegexScripts)), Type: part.TypeScriptList,
		Role: part.RoleRegexScripts, Content: part.ScriptList{Scripts: list},
	}
	if part.ValidateParts([]part.Part{made}) != nil {
		return nil, nil, nil
	}
	f.done.Scripts += len(list)
	return &made, before, after
}

func (f *blankFiller) fillPictures(
	ctx context.Context, parts []part.Part, kept []format.Remainder,
) ([]work.PreparedMedia, []format.Remainder, error) {
	links := make(map[uuid.UUID]string)
	for _, row := range kept {
		var address string
		if row.Owner == format.OwnerItem && json.Unmarshal(keys.Object(row.Payload)[pictureLink], &address) == nil && address != "" {
			links[row.OwnerID] = address
		}
	}
	var copied []work.PreparedMedia
	for _, one := range parts {
		list, ok := one.Content.(part.RecordList)
		if !ok {
			continue
		}
		for at := range list.Records {
			record := &list.Records[at]
			address, linked := links[record.ID]
			if record.AvatarURL != nil || !linked {
				continue
			}
			picture, err := f.picture(ctx, address)
			if err != nil {
				return nil, nil, err
			}
			if picture == nil {
				f.done.Skipped++
				continue
			}
			record.AvatarURL = &picture.ID
			copied = append(copied, *picture)
			kept = withoutField(kept, format.LinkedPicture{ItemID: record.ID, KeptField: pictureLink})
			f.done.Pictures++
		}
	}
	return copied, kept, nil
}

func (f *blankFiller) picture(ctx context.Context, address string) (*work.PreparedMedia, error) {
	if f.offline {
		return nil, nil
	}
	if copied, asked := f.pictures[address]; asked {
		return copied, nil
	}
	reading, stop := context.WithTimeout(ctx, linkedPictureTime)
	defer stop()
	copied, err := f.uploads.linkedPicture(ctx, reading, f.ownerID, address)
	f.pictures[address] = copied
	return copied, err
}
