package upload

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// losses count once for each version with them
type Repaired struct {
	Files, Unread       int
	Restored, LeftAlone int
	Pictures, Skipped   int
}

type uploadedFile struct {
	ID, WorkID, BlobID uuid.UUID
	Filename           string
	Bytes              int64
	OwnerID            *uuid.UUID
}

const uploadedFiles = `
	select original.id, original.work_id, original.blob_id, coalesce(original.filename, ''), blob.byte_size, work.owner_id
	  from work_original_files original
	  join works work on work.id = original.work_id
	  join blobs blob on blob.id = original.blob_id`

func (f uploadedFile) owner() uuid.UUID {
	if f.OwnerID == nil {
		return uuid.Nil
	}
	return *f.OwnerID
}

func (s *Service) Repair(ctx context.Context, offline bool) (Repaired, error) {
	var done Repaired
	rows, err := s.pool.Query(ctx, uploadedFiles+`
		 where work.type in ('character', 'lorebook', 'preset', 'pack', 'theme')
		   and exists (select from work_versions where original_file_id = original.id)
		 order by work.created_at, work.id, original.number
	`)
	if err != nil {
		return done, fmt.Errorf("list the uploaded files: %w", err)
	}
	files, err := pgx.CollectRows(rows, pgx.RowToStructByPos[uploadedFile])
	if err != nil {
		return done, fmt.Errorf("list the uploaded files: %w", err)
	}
	for at, file := range files {
		if err := s.repairFile(ctx, file, offline, &done); err != nil {
			return done, fmt.Errorf("file %d of %d, oldest work first: %w", at+1, len(files), err)
		}
	}
	return done, nil
}

func (s *Service) repairFile(ctx context.Context, file uploadedFile, offline bool, done *Repaired) error {
	done.Files++
	now, readings, err := s.readAgain(ctx, file)
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil {
		done.Unread++
		return nil
	}
	lost, err := lossesIn(readings, now)
	if err != nil || len(lost) == 0 {
		return err
	}
	if linked := len(now.Parsed.LinkedPictures); offline && linked > 0 {
		done.Skipped += linked
		return nil
	}
	return inPlace(ctx, s.pool, file.WorkID, func(ctx context.Context, tx pgx.Tx) error {
		return s.repairVersions(ctx, tx, file, now, lost, done)
	})
}

func inPlace(
	ctx context.Context, pool *pgxpool.Pool, workID uuid.UUID, change func(context.Context, pgx.Tx) error,
) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `set local illarin.updating_page = 'on'`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `select from works where id = $1 for update`, workID); err != nil {
			return fmt.Errorf("lock the work: %w", err)
		}
		return change(ctx, tx)
	})
}

func versionsWhere(ctx context.Context, tx pgx.Tx, workID uuid.UUID, which string, arg any) ([]work.FullVersion, error) {
	rows, err := tx.Query(ctx, `
		select coalesce(number, 0) from work_versions where work_id = $1 and `+which+` order by number nulls last
	`, workID, arg)
	if err != nil {
		return nil, fmt.Errorf("list a work's versions: %w", err)
	}
	numbers, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil {
		return nil, fmt.Errorf("list a work's versions: %w", err)
	}
	versions := make([]work.FullVersion, len(numbers))
	for at, number := range numbers {
		if number == 0 {
			versions[at], err = work.ReadWorking(ctx, tx, workID)
		} else {
			versions[at], err = work.ReadVersion(ctx, tx, workID, number)
		}
		if err != nil {
			return nil, err
		}
	}
	return versions, nil
}

func (s *Service) readAgain(ctx context.Context, file uploadedFile) (preparedImport, []reading, error) {
	inspected, err := format.InspectWithLimits(
		ctx, s.store, file.BlobID, file.Bytes, file.Filename, s.settings.ProbeLimits)
	if err != nil {
		return preparedImport{}, nil, err
	}
	resolution, matched, err := s.reg.Resolve(inspected)
	if err != nil {
		return preparedImport{}, nil, err
	}
	if !matched {
		return preparedImport{}, nil, format.ErrUnsupportedFormat
	}
	parsed, err := resolution.Module.Parse(ctx, inspected, resolution.Match)
	if err != nil {
		return preparedImport{}, nil, err
	}
	now := preparedImport{Parsed: parsed}
	if now.Parts, err = part.Place(parsed.Type, parsed.Parts); err != nil {
		return preparedImport{}, nil, err
	}
	if err := part.ValidateParts(now.Parts); err != nil {
		return preparedImport{}, nil, err
	}
	readings, err := earlierReadings(ctx, inspected, resolution.Match, now)
	return now, readings, err
}

func lossesIn(readings []reading, now preparedImport) ([]reading, error) {
	var lost []reading
	for _, one := range readings {
		same, err := one.same(one.matching(now.Parts, now.Parsed.Remainder))
		if err != nil {
			return nil, err
		}
		if !same || one.format != now.Parsed.Format || len(now.Parsed.LinkedPictures) > 0 {
			lost = append(lost, one)
		}
	}
	return lost, nil
}

func (s *Service) repairVersions(
	ctx context.Context, tx pgx.Tx, file uploadedFile, now preparedImport, lost []reading, done *Repaired,
) error {
	versions, err := versionsWhere(ctx, tx, file.WorkID, `original_file_id = $2`, file.ID)
	if err != nil {
		return err
	}
	for _, version := range versions {
		untouched, err := untouchedReadings(ctx, tx, version, lost)
		if err != nil {
			return err
		}
		if len(untouched) > 0 && len(now.Parsed.LinkedPictures) > 0 {
			if now, err = s.copyLinkedPictures(ctx, file.owner(), now); err != nil {
				return err
			}
			now.Parsed.LinkedPictures = nil
			done.Pictures += len(now.Media)
			if lost, err = lossesIn(lost, now); err != nil || len(lost) == 0 {
				return err
			}
		}
		done.Restored += len(untouched)
		done.LeftAlone += len(lost) - len(untouched)
		if err := restore(ctx, tx, file, version, now, untouched); err != nil {
			return err
		}
	}
	return nil
}

func untouchedReadings(
	ctx context.Context, tx pgx.Tx, version work.FullVersion, lost []reading,
) ([]reading, error) {
	parts, err := part.Read(ctx, tx, version.ID)
	if err != nil {
		return nil, err
	}
	if private.RestorePrompts(ctx, tx, version.ID, parts) != nil {
		return nil, errors.New("read a private prompt: its text is missing")
	}
	var untouched []reading
	for _, one := range lost {
		same, err := one.same(one.matching(parts, asRemainder(version.Preserved)))
		if err != nil {
			return nil, err
		}
		if same && version.OriginalFormat == one.format {
			untouched = append(untouched, one)
		}
	}
	return untouched, nil
}

func asRemainder(kept []work.VersionPreserved) []format.Remainder {
	rows := make([]format.Remainder, 0, len(kept))
	for _, row := range kept {
		rows = append(rows, format.Remainder{
			Owner: format.Owner(row.Owner), OwnerID: row.OwnerID, Namespace: row.Namespace, Payload: []byte(row.Payload),
		})
	}
	return rows
}

func restore(
	ctx context.Context, tx pgx.Tx, file uploadedFile, version work.FullVersion, now preparedImport, untouched []reading,
) error {
	if len(untouched) == 0 {
		return nil
	}
	parts, rows := slices.Clone(version.Parts), asRemainder(version.Preserved)
	for _, one := range untouched {
		stored := one.matching(version.Parts, rows)
		found, err := one.withStoredIDs(stored, one.matching(now.Parts, now.Parsed.Remainder))
		if err != nil {
			return err
		}
		for _, arriving := range found.parts {
			at := slices.IndexFunc(parts, func(held part.Part) bool { return held.Role == arriving.Role })
			if at < 0 {
				parts = append(parts, arriving)
				continue
			}
			arriving.Hidden = parts[at].Hidden
			parts[at] = arriving
		}
		if err := replaceKept(ctx, tx, file.WorkID, version.ID, stored.kept, found.kept); err != nil {
			return err
		}
	}
	if err := saveInPlace(ctx, tx, file.WorkID, version.ID, parts, now.Media); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `update work_versions set original_format = $2 where id = $1`,
		version.ID, now.Parsed.Format); err != nil {
		return fmt.Errorf("record what the file is: %w", err)
	}
	if _, err := tx.Exec(ctx, `update work_original_files set format = $2 where id = $1 and format <> $2`,
		file.ID, now.Parsed.Format); err != nil {
		return fmt.Errorf("record what the file is: %w", err)
	}
	return nil
}

func (r reading) matching(parts []part.Part, kept []format.Remainder) reading {
	found := reading{format: r.format}
	owners := make(map[uuid.UUID]bool)
	for _, one := range parts {
		if slices.ContainsFunc(r.parts, func(wanted part.Part) bool { return wanted.Role == one.Role }) {
			found.parts = append(found.parts, one)
			owners[one.ID] = true
			for _, id := range part.ItemIDs(one.Content) {
				owners[id] = true
			}
		}
	}
	for _, row := range kept {
		if row.Owner == format.OwnerWork && slices.ContainsFunc(r.kept, func(held format.Remainder) bool {
			return held.Owner == format.OwnerWork && held.Namespace == row.Namespace
		}) || row.Owner != format.OwnerWork && owners[row.OwnerID] {
			found.kept = append(found.kept, row)
		}
	}
	return found
}

func (r reading) same(other reading) (bool, error) {
	was, err := comparable(r.parts, r.kept)
	if err != nil {
		return false, err
	}
	is, err := comparable(other.parts, other.kept)
	return was == is, err
}

// parts come back empty when only their kept data was lost
func (r reading) withStoredIDs(stored, found reading) (reading, error) {
	worded, err := reading{parts: r.parts}.same(reading{parts: found.parts})
	if err != nil {
		return reading{}, err
	}
	before, err := listsByRole(stored.parts)
	if err != nil {
		return reading{}, err
	}
	after, err := listsByRole(found.parts)
	if err != nil {
		return reading{}, err
	}
	ids := make(map[string]string)
	for _, one := range found.parts {
		at := slices.IndexFunc(stored.parts, func(held part.Part) bool { return held.Role == one.Role })
		if at >= 0 {
			ids[one.ID.String()] = stored.parts[at].ID.String()
		}
	}
	for list, arriving := range after {
		if worded {
			for place, item := range arriving {
				ids[item.id()] = before[list][place].id()
			}
			continue
		}
		pairBy(before[list], arriving, ids, listedItem.whole, listedItem.whole)
		pairBy(before[list], arriving, ids, listedItem.keysAndText, listedItem.keysAndText)
		pairBy(before[list], arriving, ids, listedItem.text, listedItem.text)
	}
	moved, err := withIDs(preparedUpload{Parts: found.parts, Remainder: found.kept}, ids)
	if err != nil {
		return reading{}, err
	}
	if worded {
		moved.Parts = nil
	}
	return reading{parts: moved.Parts, kept: moved.Remainder}, nil
}

// the first reader left names and patterns out
func (item listedItem) keysAndText() string {
	return fmt.Sprint(item["keys"], item["text"])
}

func replaceKept(ctx context.Context, tx pgx.Tx, workID, versionID uuid.UUID, before, after []format.Remainder) error {
	for _, row := range before {
		if _, err := tx.Exec(ctx, `
			delete from work_kept_data where version_id = $1 and owner_type = $2 and owner_id = $3 and namespace = $4
		`, versionID, string(row.Owner), row.OwnerID, row.Namespace); err != nil {
			return fmt.Errorf("replace kept data: %w", err)
		}
	}
	for _, row := range after {
		if row.Owner == format.OwnerWork {
			row.OwnerID = workID
		}
		if _, err := tx.Exec(ctx, `
			insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload) values ($1, $2, $3, $4, $5)
		`, versionID, string(row.Owner), row.OwnerID, row.Namespace, row.Payload); err != nil {
			return fmt.Errorf("replace kept data: %w", err)
		}
	}
	return nil
}

func saveInPlace(
	ctx context.Context, tx pgx.Tx, workID, versionID uuid.UUID, parts []part.Part, pictures []work.PreparedMedia,
) error {
	if err := part.WriteParts(ctx, tx, "$1::uuid", versionID, parts); err != nil {
		return err
	}
	if err := keepPictures(ctx, tx, workID, versionID, pictures); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `update work_versions set formats_stamp = '' where id = $1`, versionID); err != nil {
		return fmt.Errorf("mark a version to be measured: %w", err)
	}
	return nil
}

func keepPictures(ctx context.Context, tx pgx.Tx, workID, versionID uuid.UUID, pictures []work.PreparedMedia) error {
	for _, one := range pictures {
		if _, err := tx.Exec(ctx, `
			with kept as (
				insert into work_media (id, work_id, role, blob_id, width, height, is_extracted, copied_from)
				values ($1, $2, $3, $4, $5, $6, true, nullif($8, '')) on conflict (id) do nothing
			)
			insert into work_version_media (media_id, work_id, version_id) values ($1, $2, $7) on conflict do nothing
		`, one.ID, workID, string(one.Role), one.BlobID, one.Width, one.Height, versionID, one.CopiedFrom); err != nil {
			return fmt.Errorf("keep a linked picture: %w", err)
		}
	}
	return nil
}

// ids differ between readings of the same file
func comparable(parts []part.Part, kept []format.Remainder) (string, error) {
	var swaps, said []string
	for _, one := range parts {
		if one.Content == nil {
			continue
		}
		swaps = append(swaps, one.ID.String(), string(one.Role))
		for at, id := range part.ItemIDs(one.Content) {
			swaps = append(swaps, id.String(), fmt.Sprintf("%s %d", one.Role, at))
		}
		if prompts, ok := one.Content.(part.PromptList); ok {
			prompts.Fragments = slices.Clone(prompts.Fragments)
			for at := range prompts.Fragments {
				prompts.Fragments[at].Private = false
			}
			one.Content = prompts
		}
		written, err := one.ContentJSON()
		if err != nil {
			return "", err
		}
		content, err := decoded(written)
		if err != nil {
			return "", err
		}
		written, err = json.Marshal([]any{one.Role, withoutEmpty(content)})
		if err != nil {
			return "", err
		}
		said = append(said, string(written))
	}
	for _, row := range kept {
		payload, err := decoded(row.Payload)
		if err != nil {
			return "", err
		}
		owner := ""
		if row.Owner != format.OwnerWork {
			owner = row.OwnerID.String()
		}
		written, err := json.Marshal([]any{row.Owner, owner, row.Namespace, payload})
		if err != nil {
			return "", err
		}
		said = append(said, string(written))
	}
	placed := strings.NewReplacer(swaps...)
	for at := range said {
		said[at] = placed.Replace(said[at])
	}
	slices.Sort(said)
	return strings.Join(said, "\n"), nil
}

func decoded(raw []byte) (any, error) {
	reader := json.NewDecoder(bytes.NewReader(raw))
	reader.UseNumber()
	var value any
	err := reader.Decode(&value)
	return value, err
}

func withoutEmpty(value any) any {
	switch held := value.(type) {
	case map[string]any:
		for name, field := range held {
			if field = withoutEmpty(field); field == nil {
				delete(held, name)
			} else {
				held[name] = field
			}
		}
		if len(held) == 0 {
			return nil
		}
	case []any:
		for at := range held {
			held[at] = withoutEmpty(held[at])
		}
		if len(held) == 0 {
			return nil
		}
	case string:
		if held == "" {
			return nil
		}
	case bool:
		if !held {
			return nil
		}
	}
	return value
}
