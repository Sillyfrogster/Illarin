package character

import (
	"encoding/json"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/book"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const (
	cardNamespace = "card"
	extensionsKey = "extensions"
	bookKey       = "character_book"
)

type lorebook struct {
	found            bool
	insideExtensions bool
	table            part.EntryTable
	bookFields       json.RawMessage
	entryRows        []format.Remainder
	// books describes the lorebooks the entries came from, where Lumiverse keeps its own
	books json.RawMessage
}

func (l lorebook) preserved(parts []part.Part) []format.Remainder {
	if !l.found {
		return nil
	}
	var holder uuid.UUID
	for _, element := range parts {
		if element.Role == part.RoleLorebookEntries {
			holder = element.ID
			break
		}
	}
	rows := make([]format.Remainder, 0, len(l.entryRows)+2)
	if len(l.bookFields) > 0 {
		rows = append(rows, format.Remainder{
			Owner: format.OwnerElement, OwnerID: holder,
			Namespace: bookKey, Payload: l.bookFields,
		})
	}
	if len(l.books) > 0 {
		rows = append(rows, format.Remainder{
			Owner: format.OwnerElement, OwnerID: holder,
			Namespace: lumiverseBookKey, Payload: l.books,
		})
	}
	return append(rows, l.entryRows...)
}

func (c card) lorebook() lorebook {
	read := c.cardLorebook()
	if c.bundled {
		return c.modules.lumiverseLorebook(read)
	}
	return read
}

func (c card) cardLorebook() lorebook {
	raw := c.fields[bookKey]
	insideExtensions := false
	if len(raw) == 0 {
		raw = c.extensions()[bookKey]
		insideExtensions = true
	}
	var source map[string]json.RawMessage
	if len(raw) == 0 || json.Unmarshal(raw, &source) != nil {
		return lorebook{}
	}
	var entryPayloads []json.RawMessage
	if entriesRaw, present := source["entries"]; !present || json.Unmarshal(entriesRaw, &entryPayloads) != nil {
		return lorebook{}
	}
	delete(source, "entries")

	entries, entryFields := book.Read(book.Card, entryPayloads)
	read := lorebook{
		found:            true,
		insideExtensions: insideExtensions,
		table:            part.EntryTable{Entries: entries},
	}
	for _, entry := range entries {
		if fields, held := entryFields[entry.ID]; held {
			read.entryRows = append(read.entryRows, format.Remainder{
				Owner: format.OwnerItem, OwnerID: entry.ID, Namespace: bookKey, Payload: fields,
			})
		}
	}
	if len(source) > 0 {
		read.bookFields, _ = json.Marshal(source)
	}
	return read
}
