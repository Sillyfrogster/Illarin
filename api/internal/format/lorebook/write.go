package lorebook

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/book"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/google/uuid"
)

// SillyTavern finds an entry by its uid, so the uid has to be the key it sits under
func (m Module) Write(_ context.Context, work format.ExportWork) (format.MainFile, error) {
	written := book.Write(m.layout, book.Entries(work), keptEntries(work.Preserved))
	body := make(map[string]json.RawMessage)
	keys.WriteIfSet(body, nameKey, work.Header.Name != "", work.Header.Name)
	switch m.layout {
	case book.SillyTavern:
		keyed := make(map[string]map[string]json.RawMessage, len(written))
		for index, fields := range written {
			fields["uid"] = keys.Must(index)
			keyed[strconv.Itoa(index)] = fields
		}
		body[entriesKey] = keys.Must(keyed)
	case book.Lumiverse:
		body["version"], body[markerKey] = keys.Must(1), keys.Must(lumiverseMark)
		body[entriesKey] = keys.Must(written)
	default:
		body[entriesKey] = keys.Must(written)
	}
	m.restoreBook(body, work.Preserved)
	document, err := json.Marshal(body)
	if err != nil {
		return format.MainFile{}, fmt.Errorf("write the %s file: %w", m.id, err)
	}
	return format.MainFile{Body: document, MediaType: "application/json", Extension: ".json"}, nil
}

func keptEntries(rows []format.Remainder) map[uuid.UUID]book.Kept {
	kept := make(map[uuid.UUID]book.Kept)
	for _, row := range rows {
		if layout, known := entryNamespaces[row.Namespace]; known && row.Owner == format.OwnerItem {
			kept[row.OwnerID] = book.Kept{Layout: layout, Fields: keys.Object(row.Payload)}
		}
	}
	return kept
}

// restoreBook leaves Lumiverse's own marker out of other files
func (m Module) restoreBook(body map[string]json.RawMessage, rows []format.Remainder) {
	extensions := make(map[string]json.RawMessage)
	for _, row := range rows {
		if row.Owner != format.OwnerWork {
			continue
		}
		if row.Namespace != bookNamespace {
			extensions[row.Namespace] = row.Payload
			continue
		}
		fields := keys.Object(row.Payload)
		var marker string
		_ = json.Unmarshal(fields[markerKey], &marker)
		if m.layout != book.Lumiverse && marker == lumiverseMark {
			for _, own := range []string{markerKey, "version", "metadata", "exported_at"} {
				delete(fields, own)
			}
		}
		keys.MergeAbsent(body, fields)
	}
	if len(extensions) == 0 {
		return
	}
	held := keys.Object(body[extensionsKey])
	keys.MergeAbsent(held, extensions)
	body[extensionsKey] = keys.Must(held)
}
