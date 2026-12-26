package lorebook

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/book"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const (
	ID            = "lorebook"
	SillyTavernID = "lorebook_sillytavern"
	LumiverseID   = "lorebook_lumiverse"
	Type          = "lorebook"
)

const (
	bookNamespace = "lorebook"
	extensionsKey = "extensions"
	entriesKey    = "entries"
	nameKey       = "name"
	markerKey     = "type"
	lumiverseMark = "lumiverse_world_book"
)

// entryNamespaces says which layout an entry's kept data is in
var entryNamespaces = map[string]book.Layout{
	"lorebook_entry":             book.Card,
	"lorebook_sillytavern_entry": book.SillyTavern,
	"lorebook_lumiverse_entry":   book.Lumiverse,
}

type Module struct {
	id, label      string
	layout         book.Layout
	entryNamespace string
	recognition    format.Recognition
	origins        []string
}

var (
	Plain = Module{
		id: ID, label: "Lorebook", layout: book.Card, entryNamespace: "lorebook_entry",
		recognition: format.Recognition{
			Type:     format.RecognitionShape,
			Required: map[string]format.ValueType{entriesKey: format.ValueArray},
		},
		origins: []string{ID, format.OriginalFormatIllarin, format.OriginalFormatV1},
	}
	SillyTavern = Module{
		id: SillyTavernID, label: "SillyTavern lorebook", layout: book.SillyTavern,
		entryNamespace: "lorebook_sillytavern_entry",
		recognition: format.Recognition{
			Type:     format.RecognitionShape,
			Required: map[string]format.ValueType{entriesKey: format.ValueObject},
		},
		origins: []string{
			SillyTavernID, ID, LumiverseID, format.OriginalFormatIllarin, format.OriginalFormatV1,
		},
	}
	Lumiverse = Module{
		id: LumiverseID, label: "Lumiverse lorebook", layout: book.Lumiverse,
		entryNamespace: "lorebook_lumiverse_entry",
		recognition: format.Recognition{
			Type: format.RecognitionMarker, Path: []string{markerKey}, Values: []string{lumiverseMark},
		},
		origins: []string{LumiverseID},
	}
)

func Modules() []format.Reader { return []format.Reader{Plain, SillyTavern, Lumiverse} }

func (m Module) ID() string { return m.id }

func (m Module) Declaration() format.Declaration {
	recognition := m.recognition
	recognition.Containers = []format.Container{format.JSON}
	none := format.DirectionalRoleSupport{
		Read:  format.RoleSupport{Grade: format.SupportNone},
		Write: format.RoleSupport{Grade: format.SupportNone},
	}
	declared := format.Declaration{
		ID: m.id, Label: m.label, Type: Type,
		Direction:   format.Direction{Read: true, Write: true},
		Recognition: []format.Recognition{recognition},
		Roles: map[part.Role]format.DirectionalRoleSupport{
			part.RoleLorebookEntries: {
				Read:  format.RoleSupport{Grade: format.SupportFull},
				Write: format.RoleSupport{Grade: format.SupportFull},
			},
			part.RoleGallery: none, part.RoleCreatorNotes: none,
		},
		Header: []format.HeaderField{format.HeaderName},
		Limits: format.ContentLimits{
			PayloadBytes: part.MaxPayloadBytes, CollectionItems: part.MaxCollectionItems,
			ItemBytes: part.MaxItemBytes,
		},
		ConsumedKeys: []string{entriesKey, nameKey},
		Preservation: format.PreservationDeclaration{
			Body: bookNamespace, Container: []string{extensionsKey},
		},
		TestedOriginalFormats: m.origins,
	}
	if slices.Contains(m.origins, format.OriginalFormatV1) {
		declared.PreservesOriginalFormats = []string{format.OriginalFormatV1}
	}
	if m.layout != book.Lumiverse {
		declared.KeptLosses = lostFolders
	}
	return declared
}

func lostFolders(rows []format.Remainder) []format.KeptLoss {
	count := 0
	for _, row := range rows {
		if row.Owner == format.OwnerItem && entryNamespaces[row.Namespace] == book.Lumiverse &&
			book.Filed(row.Payload) {
			count++
		}
	}
	return book.FolderLoss(count)
}

func (m Module) Match(file format.Inspection) (format.Match, bool) {
	return format.MatchByDeclaration(file, m.Declaration())
}

func (m Module) Parse(
	_ context.Context,
	file format.Inspection,
	match format.Match,
) (format.Parsed, error) {
	payload, ok := match.Payload(file)
	if !ok {
		return format.Parsed{}, fmt.Errorf("%s payload: the matched payload is missing", m.id)
	}
	source := maps.Clone(payload.Root)
	listed, readable := m.listed(source[entriesKey])
	if !readable {
		return format.Parsed{}, format.MalformedInput(
			fmt.Errorf("%s entries: the file holds no list of entries", m.id),
		)
	}
	delete(source, entriesKey)

	entries, entryFields := book.Read(m.layout, listed)
	var name string
	keys.Take(source, nameKey, &name)
	return format.Parsed{
		Type: Type, Format: m.id,
		Header: format.Header{Name: strings.TrimSpace(name), Blurb: blurb(source)},
		Parts: []part.Part{{
			ID: uuid.New(), Type: part.TypeEntryTable, Role: part.RoleLorebookEntries,
			Content: part.EntryTable{Entries: entries},
		}},
		Remainder: m.remainder(source, entries, entryFields),
	}, nil
}

// listed also reads SillyTavern's object of numbered entries
func (m Module) listed(raw json.RawMessage) ([]json.RawMessage, bool) {
	var entries []json.RawMessage
	if m.layout != book.SillyTavern {
		return entries, json.Unmarshal(raw, &entries) == nil
	}
	var keyed map[string]json.RawMessage
	if json.Unmarshal(raw, &keyed) != nil {
		return nil, false
	}
	for _, key := range slices.SortedFunc(maps.Keys(keyed), byNumber) {
		entries = append(entries, keyed[key])
	}
	return entries, true
}

func byNumber(a, b string) int {
	first, firstWord := strconv.Atoi(a)
	second, secondWord := strconv.Atoi(b)
	switch {
	case firstWord == nil && secondWord == nil:
		return cmp.Compare(first, second)
	case firstWord == nil:
		return -1
	case secondWord == nil:
		return 1
	default:
		return strings.Compare(a, b)
	}
}

func (m Module) remainder(
	source map[string]json.RawMessage,
	entries []part.Entry,
	entryFields map[uuid.UUID]json.RawMessage,
) []format.Remainder {
	extensions := make(map[string]json.RawMessage)
	if raw, held := source[extensionsKey]; held {
		if json.Unmarshal(raw, &extensions) == nil {
			delete(source, extensionsKey)
		} else {
			extensions = make(map[string]json.RawMessage)
		}
	}
	if collision, clash := extensions[bookNamespace]; clash {
		source[extensionsKey], _ = json.Marshal(
			map[string]json.RawMessage{bookNamespace: collision},
		)
		delete(extensions, bookNamespace)
	}

	rows := make([]format.Remainder, 0, len(extensions)+len(entryFields)+1)
	if len(source) > 0 {
		payload, _ := json.Marshal(source)
		rows = append(rows, format.Remainder{
			Owner: format.OwnerWork, Namespace: bookNamespace, Payload: payload,
		})
	}
	for _, namespace := range slices.Sorted(maps.Keys(extensions)) {
		rows = append(rows, format.Remainder{
			Owner: format.OwnerWork, Namespace: namespace, Payload: extensions[namespace],
		})
	}
	for _, entry := range entries {
		fields, held := entryFields[entry.ID]
		if !held {
			continue
		}
		rows = append(rows, format.Remainder{
			Owner: format.OwnerItem, OwnerID: entry.ID,
			Namespace: m.entryNamespace, Payload: fields,
		})
	}
	return rows
}

func blurb(source map[string]json.RawMessage) string {
	var description string
	_ = json.Unmarshal(source["description"], &description)
	return truncate(strings.TrimSpace(description), format.MaxBlurbRunes)
}

func truncate(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	cut := string(runes[:limit])
	if space := strings.LastIndexFunc(cut, unicode.IsSpace); space > 0 {
		cut = cut[:space]
	}
	return strings.TrimSpace(cut)
}
