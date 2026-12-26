package block

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrInvalid = errors.New("invalid block")

// notesName gives the notes one id across versions, since they are a column and not a part
var notesName = uuid.MustParse("8d1f6a0e-3f0b-4c1a-9d53-2b8f1f0f6f51")

// Read returns what one version of a work holds, in page order
func Read(ctx context.Context, q db.DBTX, versionID uuid.UUID) ([]Block, error) {
	var workID uuid.UUID
	var workType, notes string
	err := q.QueryRow(ctx, `
		select work.id, work.type, version.creator_notes
		  from work_versions version join works work on work.id = version.work_id
		 where version.id = $1
	`, versionID).Scan(&workID, &workType, &notes)
	if err != nil {
		return nil, fmt.Errorf("read the version to open: %w", err)
	}
	rows, err := q.Query(ctx, `
		select role, id, type, shape, hidden, options, content from work_parts where version_id = $1
	`, versionID)
	if err != nil {
		return nil, fmt.Errorf("read a version's parts: %w", err)
	}
	type part struct {
		element Element
		hidden  bool
	}
	parts := make(map[Role]part)
	_, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Role, error) {
		var found part
		var shape int
		var options, content []byte
		if err := row.Scan(&found.element.Role, &found.element.ID, &found.element.Type, &shape,
			&found.hidden, &options, &content); err != nil {
			return "", err
		}
		if err := json.Unmarshal(options, &found.element.Options); err != nil {
			return "", err
		}
		known, ok := schemas[found.element.Type]
		if !ok {
			return "", fmt.Errorf("no element type %q", found.element.Type)
		}
		var err error
		if found.element.Content, err = known.read(shape, content); err != nil {
			return "", fmt.Errorf("read the %s part: %w", found.element.Role, err)
		}
		parts[found.element.Role] = found
		return found.element.Role, nil
	})
	if err != nil {
		return nil, fmt.Errorf("read a version's parts: %w", err)
	}
	if notes != "" {
		parts[RoleCreatorNotes] = part{element: notesElement(workID, notes)}
	}

	definitions, _ := Definitions(workType)
	blocks := make([]Block, 0, len(definitions))
	for _, definition := range definitions {
		holder := Block{
			ID: uuid.NewSHA1(workID, []byte(definition.ID)), Definition: definition.ID,
		}
		for _, defined := range definition.Elements {
			found, held := parts[defined.Role]
			if !held {
				continue
			}
			holder.Elements = append(holder.Elements, found.element)
			holder.Hidden = holder.Hidden || found.hidden
			delete(parts, defined.Role)
		}
		if len(holder.Elements) == 0 {
			continue
		}
		blocks = append(blocks, holder)
	}
	for role := range parts {
		return nil, fmt.Errorf("a %s has no place for a %s part", workType, role)
	}
	return blocks, nil
}

// ReadWorking returns what a work's owner edits: its draft, or else what is published
func ReadWorking(ctx context.Context, q db.DBTX, workID uuid.UUID) ([]Block, error) {
	return readFrom(ctx, q, `select working_of($1)`, workID)
}

// ReadShown returns what readers see of a work, or its draft until it is published
func ReadShown(ctx context.Context, q db.DBTX, workID uuid.UUID) ([]Block, error) {
	return readFrom(ctx, q, `select shown_of($1)`, workID)
}

func readFrom(ctx context.Context, q db.DBTX, find string, workID uuid.UUID) ([]Block, error) {
	var versionID *uuid.UUID
	if err := q.QueryRow(ctx, find, workID).Scan(&versionID); err != nil {
		return nil, fmt.Errorf("find the version to open: %w", err)
	}
	if versionID == nil {
		return nil, fmt.Errorf("find the version to open: %w", pgx.ErrNoRows)
	}
	return Read(ctx, q, *versionID)
}

func notesElement(workID uuid.UUID, notes string) Element {
	return Element{
		ID: uuid.NewSHA1(notesName, workID[:]), Type: TypeProse, Role: RoleCreatorNotes,
		Options: Options{Display: DisplayRich}, Content: Prose{Text: notes},
	}
}

// SaveDraft makes a work's draft hold exactly these blocks
func SaveDraft(ctx context.Context, q db.DBTX, workID uuid.UUID, blocks []Block) error {
	if err := ValidateParts(Elements(blocks)); err != nil {
		return fmt.Errorf("%w: %v", ErrInvalid, err)
	}
	return WriteParts(ctx, q, "draft_of($1)", workID, blocks)
}

// WriteParts takes find as SQL naming the version, so a save can look its draft up in one query
func WriteParts(ctx context.Context, q db.DBTX, find string, of uuid.UUID, blocks []Block) error {
	kept := []string{}
	notes := ""
	for _, holder := range blocks {
		for _, element := range holder.Elements {
			if element.Role == "" {
				return fmt.Errorf("%w: a section without a role belongs to the page, not the work", ErrInvalid)
			}
			if element.Role == RoleCreatorNotes {
				if written, ok := element.Content.(Prose); ok {
					notes = written.Text
				}
				continue
			}
			if slices.Contains(kept, string(element.Role)) {
				return fmt.Errorf("%w: a work holds one %s part", ErrInvalid, element.Role)
			}
			kept = append(kept, string(element.Role))
			if err := writePart(ctx, q, find, of, element, holder.Hidden); err != nil {
				return err
			}
		}
	}
	if _, err := q.Exec(ctx, `
		delete from work_parts where version_id = (select `+find+`) and role <> all($2)
	`, of, kept); err != nil {
		return fmt.Errorf("remove dropped parts: %w", err)
	}
	if _, err := q.Exec(ctx, `update work_versions set creator_notes = $2 where id = (select `+find+`)`, of, notes); err != nil {
		return fmt.Errorf("save the creator's notes: %w", err)
	}
	return nil
}

func writePart(ctx context.Context, q db.DBTX, find string, of uuid.UUID, element Element, hidden bool) error {
	known, ok := schemas[element.Type]
	if !ok {
		return fmt.Errorf("no element type %q", element.Type)
	}
	content, err := element.ContentJSON()
	if err != nil {
		return err
	}
	options, err := json.Marshal(element.Options)
	if err != nil {
		return err
	}
	if _, err := q.Exec(ctx, `
		insert into work_parts (version_id, role, id, type, shape, hidden, options, content, files)
		select `+find+`, $2, $3, $4, $5, $6, $7, $8, $9
		on conflict (version_id, role) do update
		   set id = excluded.id, type = excluded.type, shape = excluded.shape, hidden = excluded.hidden,
		       options = excluded.options, content = excluded.content, files = excluded.files
	`, of, element.Role, element.ID, element.Type, known.version(), hidden, options, content, FileIDs(element.Content)); err != nil {
		return fmt.Errorf("save the %s part: %w", element.Role, err)
	}
	return nil
}

func Elements(blocks []Block) []Element {
	elements := make([]Element, 0)
	for _, holder := range blocks {
		elements = append(elements, holder.Elements...)
	}
	return elements
}
