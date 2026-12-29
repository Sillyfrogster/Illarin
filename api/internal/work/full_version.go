// A full version is one published version of a work with its recorded content, read back whole.
package work

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type Version struct {
	ID                    uuid.UUID
	Number                int
	RecordedAt            time.Time
	Initial               bool
	VersionLabel          string
	Summary               string
	Notes                 string
	NotesEditedAt         *time.Time
	WithdrawnAt           *time.Time
	WithdrawalExplanation string
	Downloads             *int
}

func RedactWithdrawn(version *Version) {
	if version.WithdrawnAt == nil {
		return
	}
	version.ID = uuid.Nil
	version.Initial = false
	version.VersionLabel = ""
	version.Summary = ""
	version.Notes = ""
	version.NotesEditedAt = nil
	version.WithdrawnAt = nil
}

type FullVersion struct {
	Version
	Type           string
	OriginalFormat string
	OriginalFileID *uuid.UUID
	Metadata       VersionMetadata
	Parts          []part.Part
	Preserved      []VersionPreserved
}

type VersionMetadata struct {
	Name           string
	Blurb          string
	Tags           []string
	IsNSFW         *bool
	CreditedAuthor string
	Nickname       string
	WorkVersion    string
	Cover          *uuid.UUID
	Look           json.RawMessage
}

type VersionPreserved struct {
	Owner     string
	OwnerID   uuid.UUID
	Namespace string
	Payload   string
}

const versionColumns = `
	select version.id, coalesce(version.number, 0), version.recorded_at, version.initial_recorded,
	       version.version_label, version.summary, version.notes, version.notes_edited_at,
	       version.withdrawn_at, coalesce(version.withdrawal_explanation, ''),
	       work.type, coalesce(version.original_format, ''), version.original_file_id,
	       version.name, version.blurb, version.tags, version.is_nsfw, version.credited_author,
	       version.nickname, version.work_version, version.cover_media_id, version.look
	  from work_versions version join works work on work.id = version.work_id
	 where version.work_id = $1 and `

func ReadVersion(ctx context.Context, tx pgx.Tx, workID uuid.UUID, number int) (FullVersion, error) {
	return readVersion(ctx, tx, `version.number = $2`, workID, number)
}

// ReadWorking reads the version its owner edits: the draft, or else what is published
func ReadWorking(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (FullVersion, error) {
	return readVersion(ctx, tx, `version.id = working_of($1)`, workID)
}

// ReadShown reads the version readers have, or the draft until the work is published
func ReadShown(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (FullVersion, error) {
	return readVersion(ctx, tx, `version.id = shown_of($1)`, workID)
}

func readVersion(ctx context.Context, tx pgx.Tx, which string, args ...any) (FullVersion, error) {
	var found FullVersion
	about := &found.Metadata
	err := tx.QueryRow(ctx, versionColumns+which, args...).Scan(
		&found.ID, &found.Number, &found.RecordedAt, &found.Initial, &found.VersionLabel,
		&found.Summary, &found.Notes, &found.NotesEditedAt, &found.WithdrawnAt, &found.WithdrawalExplanation,
		&found.Type, &found.OriginalFormat, &found.OriginalFileID,
		&about.Name, &about.Blurb, &about.Tags, &about.IsNSFW, &about.CreditedAuthor,
		&about.Nickname, &about.WorkVersion, &about.Cover, &about.Look)
	if errors.Is(err, pgx.ErrNoRows) {
		return FullVersion{}, ErrNotFound
	}
	if err != nil {
		return FullVersion{}, fmt.Errorf("read a version: %w", err)
	}
	if found.Parts, err = part.Read(ctx, tx, found.ID); err != nil {
		return FullVersion{}, err
	}
	found.Preserved, err = ReadPreserved(ctx, tx, found.ID)
	return found, err
}

// ReadPreserved reads what the version's file held that Illarin can't read
func ReadPreserved(ctx context.Context, q db.DBTX, versionID uuid.UUID) ([]VersionPreserved, error) {
	rows, err := q.Query(ctx, `
		select owner_type, owner_id, namespace, payload::text
		  from work_kept_data where version_id = $1
		 order by namespace, owner_id, owner_type
	`, versionID)
	if err != nil {
		return nil, fmt.Errorf("read preserved data: %w", err)
	}
	kept, err := pgx.CollectRows(rows, pgx.RowToStructByPos[VersionPreserved])
	if err != nil {
		return nil, fmt.Errorf("read preserved data: %w", err)
	}
	return kept, nil
}

func (v FullVersion) KeptRows() []format.Remainder {
	rows := make([]format.Remainder, 0, len(v.Preserved))
	for _, row := range v.Preserved {
		rows = append(rows, format.Remainder{
			Owner: format.Owner(row.Owner), OwnerID: row.OwnerID, Namespace: row.Namespace, Payload: []byte(row.Payload),
		})
	}
	return rows
}
