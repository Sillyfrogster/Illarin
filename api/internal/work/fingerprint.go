package work

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"hash"
	"slices"
	"strconv"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// contentFingerprint covers the work itself and leaves out its page: the look, blurb, tags and notes
func (s *Service) contentFingerprint(ctx context.Context, q db.DBTX, version FullVersion) (string, error) {
	digest := sha256.New()
	about := version.Metadata
	fmt.Fprintf(digest, "asset\x00%s\x00%s\n", version.Type, version.OriginalFormat)
	if err := s.fingerprintUpload(ctx, q, version, digest); err != nil {
		return "", err
	}

	values := map[format.HeaderField]string{
		format.HeaderName:           about.Name,
		format.HeaderBlurb:          about.Blurb,
		format.HeaderWorkVersion:    about.WorkVersion,
		format.HeaderCreditedAuthor: about.CreditedAuthor,
		format.HeaderNickname:       about.Nickname,
	}
	for _, field := range s.reg.ExportedHeaderFields(version.Type) {
		if field == format.HeaderBlurb {
			continue
		}
		fmt.Fprintf(digest, "header\x00%s\x00%s\n", field, values[field])
	}

	elements := make([]block.Element, 0)
	for _, holder := range version.Blocks {
		elements = append(elements, holder.Elements...)
	}
	names, err := fingerprintNames(ctx, q, version.ID, elements)
	if err != nil {
		return "", err
	}
	slices.SortFunc(elements, func(a, b block.Element) int {
		return strings.Compare(names[a.ID], names[b.ID])
	})
	for _, element := range elements {
		if element.Content == nil || element.Content.Empty() || element.Role == block.RoleCreatorNotes {
			continue
		}
		if prompts, ok := element.Content.(block.PromptList); ok {
			prompts.Fragments = append([]block.PromptFragment(nil), prompts.Fragments...)
			for index := range prompts.Fragments {
				prompts.Fragments[index].Private = false
			}
			element.Content = prompts
		}
		content, err := element.ContentJSON()
		if err != nil {
			return "", fmt.Errorf("fingerprint the %s element: %w", element.Role, err)
		}
		var value any
		decoder := json.NewDecoder(strings.NewReader(string(content)))
		decoder.UseNumber()
		if err := decoder.Decode(&value); err != nil {
			return "", err
		}
		content, err = json.Marshal(SteadyIDs(value, names))
		if err != nil {
			return "", err
		}
		fmt.Fprintf(digest, "element\x00%s\x00%s\n", names[element.ID], content)
	}

	if err := fingerprintPreserved(version.Preserved, names, digest); err != nil {
		return "", err
	}
	ownCover := about.Cover
	if !slices.Contains(s.reg.FileFields(version.Type), "cover") {
		ownCover = nil
	}
	if err := fingerprintPictures(ctx, q, version.ID, elements, ownCover, names, digest); err != nil {
		return "", err
	}
	return hex.EncodeToString(digest.Sum(nil)), nil
}

// fingerprintUpload counts the uploaded bytes as content where the export hands them back unchanged.
func (s *Service) fingerprintUpload(ctx context.Context, q db.DBTX, version FullVersion, digest hash.Hash) error {
	declaration, known := s.reg.Declaration(version.OriginalFormat)
	if !known || !declaration.KeepsUpload {
		return nil
	}
	var sum []byte
	err := q.QueryRow(ctx, `
		select blob.sha256
		  from work_original_files original
		  join blobs blob on blob.id = original.blob_id
		 where original.id = $1
	`, version.OriginalFileID).Scan(&sum)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read the upload to fingerprint: %w", err)
	}
	fmt.Fprintf(digest, "upload\x00%x\n", sum)
	return nil
}

// fingerprintNames gives imported elements, items and pictures stable comparison keys.
func fingerprintNames(ctx context.Context, q db.DBTX, versionID uuid.UUID, elements []block.Element) (map[uuid.UUID]string, error) {
	names := make(map[uuid.UUID]string)
	counts := make(map[string]int)
	for _, element := range elements {
		key := string(element.Type) + "/" + string(element.Role)
		counts[key]++
		key += "/" + strconv.Itoa(counts[key])
		names[element.ID] = key
		for index, id := range block.ItemIDs(element.Content) {
			names[id] = key + "/" + strconv.Itoa(index)
		}
	}
	rows, err := q.Query(ctx, `
		select id, blob_id from work_media
		 where work_id = (select work_id from work_versions where id = $1) and blob_id is not null`, versionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, blob uuid.UUID
		if err := rows.Scan(&id, &blob); err != nil {
			return nil, err
		}
		names[id] = "picture/" + blob.String()
	}
	return names, rows.Err()
}

func fingerprintPreserved(preserved []VersionPreserved, names map[uuid.UUID]string, digest hash.Hash) error {
	entries := []string{}
	for _, kept := range preserved {
		var value any
		decoder := json.NewDecoder(strings.NewReader(kept.Payload))
		decoder.UseNumber()
		if err := decoder.Decode(&value); err != nil {
			return err
		}
		canonical, err := json.Marshal(SteadyIDs(value, names))
		if err != nil {
			return err
		}
		owner := kept.OwnerID.String()
		if stable, ok := names[kept.OwnerID]; ok {
			owner = stable
		}
		entries = append(entries, fmt.Sprintf("preserved\x00%s\x00%s\x00%s\x00%s\n",
			kept.Owner, owner, kept.Namespace, canonical))
	}
	slices.Sort(entries)
	for _, entry := range entries {
		fmt.Fprint(digest, entry)
	}
	return nil
}

func fingerprintPictures(
	ctx context.Context,
	q db.DBTX,
	versionID uuid.UUID,
	elements []block.Element,
	cover *uuid.UUID,
	names map[uuid.UUID]string,
	digest hash.Hash,
) error {
	wanted := make([]uuid.UUID, 0)
	if cover != nil {
		wanted = append(wanted, *cover)
	}
	for _, element := range elements {
		set, isSet := element.Content.(block.ImageSet)
		if !isSet {
			continue
		}
		for _, image := range set.Images {
			wanted = append(wanted, image.MediaID)
		}
	}
	if len(wanted) == 0 {
		return nil
	}
	rows, err := q.Query(ctx, `
		select id, blob_id,
		       exists (select from work_version_media kept where kept.version_id = $1 and kept.media_id = work_media.id)
		  from work_media
		 where id = any($2) and blob_id is not null
		 order by id
	`, versionID, wanted)
	if err != nil {
		return fmt.Errorf("read pictures to fingerprint: %w", err)
	}
	defer rows.Close()
	entries := []string{}
	for rows.Next() {
		var mediaID, blobID uuid.UUID
		var current bool
		if err := rows.Scan(&mediaID, &blobID, &current); err != nil {
			return fmt.Errorf("read a picture to fingerprint: %w", err)
		}
		entries = append(entries, fmt.Sprintf("picture\x00%s\x00%s\x00%t\n", names[mediaID], blobID, current))
	}
	slices.Sort(entries)
	for _, entry := range entries {
		fmt.Fprint(digest, entry)
	}
	return rows.Err()
}

// SteadyIDs swaps ids a file mints afresh for the stable names they stand for
func SteadyIDs(value any, names map[uuid.UUID]string) any {
	if len(names) == 0 {
		return value
	}
	switch held := value.(type) {
	case map[string]any:
		for key, nested := range held {
			held[key] = SteadyIDs(nested, names)
		}
		return held
	case []any:
		for index, nested := range held {
			held[index] = SteadyIDs(nested, names)
		}
		return held
	case string:
		id, err := uuid.Parse(held)
		if err != nil {
			return held
		}
		if stable, named := names[id]; named {
			return stable
		}
		return held
	default:
		return value
	}
}
