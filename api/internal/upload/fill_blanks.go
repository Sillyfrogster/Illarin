package upload

import (
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/book"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/format/script"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	pictureLink  = "avatarUrl"
	presetScript = "preset_lumiverse_script"
)

type Filled struct {
	Versions, Entries, Scripts, Pictures, Skipped int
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
	filled, err := f.fillItems(parts, kept)
	if err != nil {
		return err
	}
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

func (f *blankFiller) fillItems(parts []part.Part, kept []format.Remainder) (bool, error) {
	held := make(map[uuid.UUID]format.Remainder)
	for _, row := range kept {
		if row.Owner == format.OwnerItem {
			held[row.OwnerID] = row
		}
	}
	filledAny := false
	for _, one := range parts {
		switch content := one.Content.(type) {
		case part.EntryTable:
			for at := range content.Entries {
				entry := &content.Entries[at]
				filled, err := fillBlank(entry, readEntry, held[entry.ID].Payload)
				if err != nil {
					return false, err
				}
				if filled {
					filledAny = true
					f.done.Entries++
				}
			}
		case part.ScriptList:
			for at := range content.Scripts {
				one := &content.Scripts[at]
				if held[one.ID].Namespace != presetScript {
					continue
				}
				filled, err := fillBlank(one, readScript, held[one.ID].Payload)
				if err != nil {
					return false, err
				}
				if filled {
					filledAny = true
					f.done.Scripts++
				}
			}
		}
	}
	return filledAny, nil
}

func readEntry(payload json.RawMessage) part.Entry {
	read, _ := book.Read(book.Card, []json.RawMessage{payload})
	return read[0]
}

func readScript(payload json.RawMessage) part.Script {
	read, _ := script.Read(script.Lumiverse, []json.RawMessage{payload})
	return read[0]
}

func fillBlank[T any](stored *T, read func(json.RawMessage) T, payload json.RawMessage) (bool, error) {
	if payload == nil {
		return false, nil
	}
	var fields [3]map[string]any
	for at, one := range []T{*stored, read(payload), read(json.RawMessage(`{"empty":true}`))} {
		written, err := json.Marshal(one)
		if err != nil {
			return false, err
		}
		if err := json.Unmarshal(written, &fields[at]); err != nil {
			return false, err
		}
	}
	delete(fields[1], "id")
	if !fillFields(fields[0], fields[1], fields[2]) {
		return false, nil
	}
	written, err := json.Marshal(fields[0])
	if err != nil {
		return false, err
	}
	return true, json.Unmarshal(written, stored)
}

// usual is what empty data reads as
func fillFields(stored, read, usual map[string]any) bool {
	filled := false
	for name, value := range read {
		if inner, nested := value.(map[string]any); nested {
			held, _ := stored[name].(map[string]any)
			plain, _ := usual[name].(map[string]any)
			filled = held != nil && fillFields(held, inner, plain) || filled
			continue
		}
		if withoutEmpty(stored[name]) == nil && !reflect.DeepEqual(value, usual[name]) {
			stored[name], filled = value, true
		}
	}
	return filled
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
