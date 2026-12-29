package character

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/book"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/format/script"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const (
	lumiverseModulesEntry = "lumiverse_modules.json"
	modulesKey            = "lumiverse_modules"
	scriptsKey            = "regex_scripts"
	alternateFieldsKey    = "alternate_fields"
	booksKey              = "world_books"
	lumiverseBookKey      = "lumiverse_world_book"
	lumiverseScriptsKey   = "lumiverse_regex_scripts"
)

type modules map[string]json.RawMessage

func readModules(ctx context.Context, file format.Inspection) (modules, error) {
	if !slices.ContainsFunc(file.ZIPEntries, func(entry format.ZIPEntry) bool {
		return entry.Name == lumiverseModulesEntry
	}) {
		return nil, nil
	}
	opened, err := file.OpenZIPEntry(ctx, lumiverseModulesEntry)
	if err != nil {
		return nil, fmt.Errorf("open the archived %s: %w", lumiverseModulesEntry, err)
	}
	defer opened.Close()
	var held modules
	if json.NewDecoder(opened).Decode(&held) != nil {
		return nil, nil
	}
	return held, nil
}

func (m modules) unread() []byte {
	left := maps.Clone(m)
	if len(m.list(scriptsKey)) > 0 {
		delete(left, scriptsKey)
	}
	if len(m.books()) > 0 {
		delete(left, booksKey)
	}
	if len(left) == len(m) {
		return nil
	}
	return keys.Must(left)
}

func (m modules) list(key string) []json.RawMessage {
	var listed []json.RawMessage
	_ = json.Unmarshal(m[key], &listed)
	return listed
}

type lumiverseBook struct {
	fields  map[string]json.RawMessage
	entries []json.RawMessage
}

func (m modules) books() []lumiverseBook {
	listed := m.list(booksKey)
	books := make([]lumiverseBook, 0, len(listed))
	for _, raw := range listed {
		one := lumiverseBook{fields: keys.Object(raw)}
		if !keys.Take(one.fields, "entries", &one.entries) {
			return nil
		}
		books = append(books, one)
	}
	return books
}

func keptModules(rows []format.Remainder) modules {
	for _, row := range rows {
		if row.Namespace == MemberNamespace+lumiverseModulesEntry {
			if data, readable := ArchivedMember(row.Payload); readable {
				return keys.Object(data)
			}
		}
	}
	return nil
}

type pathed struct {
	Path string `json:"path"`
}

func (m modules) pictures(key string) []pathed {
	var listed []pathed
	_ = json.Unmarshal(m[key], &listed)
	return listed
}

const (
	otherCoversKey = "alternate_avatars"
	layersKey      = "landing_perspective_layers"
)

type lumiverseNames struct {
	expressions map[string]string
	untouched   map[string]bool
}

func (m modules) names() lumiverseNames {
	named := lumiverseNames{expressions: make(map[string]string), untouched: make(map[string]bool)}
	var expressions struct {
		Mappings map[string]string `json:"mappings"`
	}
	_ = json.Unmarshal(m["expressions"], &expressions)
	for label, entry := range expressions.Mappings {
		named.expressions[archivePath(entry)] = label
	}
	var grouped struct {
		Groups map[string]map[string]string `json:"groups"`
	}
	_ = json.Unmarshal(m["expression_groups"], &grouped)
	for group, labels := range grouped.Groups {
		for label, entry := range labels {
			named.expressions[archivePath(entry)] = group + "/" + label
		}
	}
	for _, key := range []string{otherCoversKey, layersKey} {
		for _, picture := range m.pictures(key) {
			named.untouched[archivePath(picture.Path)] = true
		}
	}
	return named
}

// card.json can hold an older copy of the scripts
func (c card) readScripts() ([]part.Script, []format.Remainder) {
	scripts, kept := script.Read(script.Lumiverse, c.modules.list(scriptsKey))
	namespace := lumiverseScriptsKey
	if len(scripts) == 0 || !c.bundled {
		read, held := script.Read(script.SillyTavern, modules(c.extensions()).list(scriptsKey))
		if len(read) > 0 && !script.Same(scripts, read) {
			scripts, kept, namespace = read, held, scriptsKey
		}
	}
	rows := make([]format.Remainder, 0, len(kept))
	for _, one := range scripts {
		if fields, held := kept[one.ID]; held {
			rows = append(rows, format.Remainder{
				Owner: format.OwnerItem, OwnerID: one.ID, Namespace: namespace, Payload: keys.Must(fields),
			})
		}
	}
	return scripts, rows
}

func (c card) dropScripts(extensions map[string]json.RawMessage) {
	if len(modules(extensions).list(scriptsKey)) > 0 {
		delete(extensions, scriptsKey)
	}
	held := modules(keys.Object(extensions[modulesKey]))
	if c.bundled || len(held.list(scriptsKey)) == 0 {
		return
	}
	delete(held, scriptsKey)
	if _, versioned := held["version"]; len(held) == 0 || versioned && len(held) == 1 {
		delete(extensions, modulesKey)
		return
	}
	extensions[modulesKey] = keys.Must(held)
}

func keptScripts(rows []format.Remainder) func(uuid.UUID) script.Kept {
	kept := make(map[uuid.UUID]script.Kept)
	for _, row := range rows {
		switch {
		case row.Owner != format.OwnerItem:
		case row.Namespace == scriptsKey:
			kept[row.OwnerID] = script.Kept{Layout: script.SillyTavern, Fields: keys.Object(row.Payload)}
		case row.Namespace == lumiverseScriptsKey:
			kept[row.OwnerID] = script.Kept{Layout: script.Lumiverse, Fields: keys.Object(row.Payload)}
		}
	}
	return func(id uuid.UUID) script.Kept { return kept[id] }
}

func writtenScripts(work format.ExportWork, as script.Layout) []map[string]json.RawMessage {
	content, _ := work.Content(part.RoleRegexScripts)
	list, _ := content.(part.ScriptList)
	return script.Write(as, list.Scripts, keptScripts(work.Preserved))
}

type lumiverseEntry struct {
	Book  int             `json:"book"`
	Entry json.RawMessage `json:"entry,omitempty"`
}

// Lumiverse ignores the card's lorebook when it has its own
func (m modules) lumiverseLorebook(card lorebook) lorebook {
	books := m.books()
	if len(books) == 0 {
		return card
	}
	read := lorebook{found: true, bookFields: card.bookFields}
	described := make([]map[string]json.RawMessage, len(books))
	texts := make(map[string]bool)
	for index, one := range books {
		described[index] = one.fields
		entries, kept := book.Read(book.Lumiverse, one.entries)
		for _, entry := range entries {
			texts[entry.Text] = true
			read.entryRows = append(read.entryRows, format.Remainder{
				Owner: format.OwnerItem, OwnerID: entry.ID, Namespace: lumiverseBookKey,
				Payload: keys.Must(lumiverseEntry{Book: index, Entry: kept[entry.ID]}),
			})
		}
		read.table.Entries = append(read.table.Entries, entries...)
	}
	read.books = keys.Must(described)
	extra := make(map[uuid.UUID]bool)
	for _, entry := range card.table.Entries {
		if !texts[entry.Text] {
			extra[entry.ID] = true
			read.table.Entries = append(read.table.Entries, entry)
		}
	}
	for _, row := range card.entryRows {
		if extra[row.OwnerID] {
			read.entryRows = append(read.entryRows, row)
		}
	}
	return read
}

func keptEntries(rows []format.Remainder) map[uuid.UUID]book.Kept {
	kept := make(map[uuid.UUID]book.Kept)
	for _, row := range rows {
		switch {
		case row.Owner != format.OwnerItem:
		case row.Namespace == bookKey:
			kept[row.OwnerID] = book.Kept{Layout: book.Card, Fields: keys.Object(row.Payload)}
		case row.Namespace == lumiverseBookKey:
			var held lumiverseEntry
			_ = json.Unmarshal(row.Payload, &held)
			kept[row.OwnerID] = book.Kept{Layout: book.Lumiverse, Fields: keys.Object(held.Entry)}
		}
	}
	return kept
}

// a new entry joins the lorebook of the entry above
func writtenBooks(work format.ExportWork) ([]map[string]json.RawMessage, bool) {
	var books []map[string]json.RawMessage
	places := make(map[uuid.UUID]int)
	for _, row := range work.Preserved {
		if row.Namespace != lumiverseBookKey {
			continue
		}
		if row.Owner == format.OwnerElement {
			_ = json.Unmarshal(row.Payload, &books)
			continue
		}
		var held lumiverseEntry
		_ = json.Unmarshal(row.Payload, &held)
		places[row.OwnerID] = held.Book
	}
	entries := book.Entries(work)
	if len(books) == 0 || len(entries) == 0 {
		return nil, false
	}
	listed := make([][]map[string]json.RawMessage, len(books))
	place := 0
	for index, fields := range book.Write(book.Lumiverse, entries, keptEntries(work.Preserved)) {
		if held, known := places[entries[index].ID]; known && held < len(books) {
			place = held
		}
		listed[place] = append(listed[place], fields)
	}
	for index, one := range books {
		one["entries"] = keys.Must(append([]map[string]json.RawMessage{}, listed[index]...))
	}
	return books, true
}

func writtenModules(records []cardFileRecord, work format.ExportWork, leftOut map[string]bool, looks []writtenLook, members []archivedFile) (archivedFile, bool) {
	held := keptModules(work.Preserved)
	written := modules{"version": keys.Must(1)}
	for key, value := range held {
		written[key] = value
	}
	changed := written.putExpressions(records)
	changed = written.dropPictures(leftOut) || changed
	changed = written.putLooks(work, looks, members) || changed
	if scripts := writtenScripts(work, script.Lumiverse); len(scripts) > 0 {
		written[scriptsKey] = keys.Must(scripts)
		changed = true
	}
	if books, held := writtenBooks(work); held {
		written[booksKey] = keys.Must(books)
		changed = true
	}
	return heldFile(lumiverseModulesEntry, keys.Must(written)), changed
}

func (m modules) dropPictures(leftOut map[string]bool) bool {
	dropped := false
	for _, key := range []string{otherCoversKey, layersKey} {
		listed := m.list(key)
		wanted := slices.DeleteFunc(slices.Clone(listed), func(raw json.RawMessage) bool {
			var picture pathed
			return json.Unmarshal(raw, &picture) == nil && leftOut[archivePath(picture.Path)]
		})
		if len(wanted) < len(listed) {
			m[key] = keys.Must(wanted)
			dropped = true
		}
	}
	return dropped
}

func (m modules) putExpressions(records []cardFileRecord) bool {
	mappings := make(map[string]string)
	groups := make(map[string]map[string]string)
	for _, record := range records {
		if record.Type != emotionFileType {
			continue
		}
		entry := strings.TrimPrefix(record.URI, embeddedPrefix)
		group, label, grouped := strings.Cut(record.Name, "/")
		if !grouped {
			mappings[record.Name] = entry
			continue
		}
		if groups[group] == nil {
			groups[group] = make(map[string]string)
		}
		groups[group][label] = entry
	}
	if len(mappings) == 0 && len(groups) == 0 && len(m.names().expressions) == 0 {
		return false
	}
	var kept struct {
		Enabled           *bool  `json:"enabled"`
		DefaultExpression string `json:"defaultExpression"`
	}
	_ = json.Unmarshal(m["expressions"], &kept)
	delete(m, "expressions")
	delete(m, "expression_groups")
	if len(mappings) > 0 {
		if _, mapped := mappings[kept.DefaultExpression]; !mapped {
			kept.DefaultExpression = ""
		}
		m["expressions"] = keys.Must(map[string]any{
			"enabled":           kept.Enabled == nil || *kept.Enabled,
			"defaultExpression": kept.DefaultExpression, "mappings": mappings,
		})
	}
	if len(groups) > 0 {
		m["expression_groups"] = keys.Must(map[string]any{"groups": groups})
	}
	return true
}

// Lumiverse reads its scripts from a card's extensions
func writtenExtensions(work format.ExportWork, formatID string) map[string]json.RawMessage {
	extensions := make(map[string]json.RawMessage)
	scripts := writtenScripts(work, script.SillyTavern)
	if len(scripts) > 0 {
		extensions[scriptsKey] = keys.Must(scripts)
	}
	if formatID == CharX {
		return extensions
	}
	if len(scripts) > 0 {
		own := map[string]json.RawMessage{"version": keys.Must(1)}
		for _, row := range work.Preserved {
			if row.Owner == format.OwnerWork && row.Namespace == modulesKey {
				own = keys.Object(row.Payload)
			}
		}
		own[scriptsKey] = keys.Must(writtenScripts(work, script.Lumiverse))
		extensions[modulesKey] = keys.Must(own)
	}
	held := modules{}
	maps.Copy(held, keptModules(work.Preserved))
	held.putLookTexts(work.Preserved, held.namedLooks(work.Parts), held.removedLooks(work.Preserved, work.Parts))
	if fields, written := held[alternateFieldsKey]; written {
		extensions[alternateFieldsKey] = fields
	}
	return extensions
}

var carriedModules = []string{
	"version", alternateFieldsKey, "expressions", "expression_groups", "has_nsfw_expressions",
	otherCoversKey, bindingsKey, layersKey,
}

func (m modules) others() int {
	count := 0
	for key, raw := range m {
		if !slices.Contains(carriedModules, key) && !blank(raw) {
			count++
		}
	}
	return count
}

func blank(raw json.RawMessage) bool {
	return slices.Contains([]string{"", `""`, "null", "[]", "{}"}, strings.TrimSpace(string(raw)))
}

func cardLosses(rows []format.Remainder) []format.KeptLoss {
	held := keptModules(rows)
	listed := held.names().untouched
	archived := make(map[string]bool)
	folders, files := 0, 0
	for _, row := range rows {
		if row.Owner == format.OwnerItem && row.Namespace == lumiverseBookKey {
			var entry lumiverseEntry
			if json.Unmarshal(row.Payload, &entry) == nil && book.Filed(entry.Entry) {
				folders++
			}
		}
		name, member := ArchivedMemberName(row.Namespace)
		archived[archivePath(name)] = member
		if member && name != lumiverseModulesEntry && !listed[archivePath(name)] {
			files++
		}
	}
	looks := slices.DeleteFunc(held.looks(), func(entry lookEntry) bool { return !archived[archivePath(entry.Path)] })
	losses := book.FolderLoss(folders)
	for _, lost := range []format.KeptLoss{
		{ID: "alternate_avatars", Label: "Other looks", Count: len(looks)},
		{ID: "perspective_layers", Label: "Perspective layers", Count: len(held.pictures(layersKey))},
		{ID: "charx_files", Label: "Extra files", Count: files},
		{ID: "lumiverse_details", Label: "Extra app settings", Count: held.others()},
	} {
		if lost.Count > 0 {
			losses = append(losses, lost)
		}
	}
	return losses
}

func olderCardLosses(rows []format.Remainder) []format.KeptLoss {
	losses := cardLosses(rows)
	details := 0
	for _, row := range rows {
		if row.Owner != format.OwnerWork || row.Namespace != cardNamespace {
			continue
		}
		fields := keys.Object(row.Payload)
		for _, key := range v3OnlyKeys {
			if key != "assets" && !blank(fields[key]) {
				details++
			}
		}
		details += len(keptRecords(format.ExportWork{Preserved: rows}, nil))
	}
	if details > 0 {
		losses = append(losses, format.KeptLoss{ID: "card_details", Label: "Other card details", Count: details})
	}
	return losses
}

func StoredScripts(rows []format.Remainder) ([]part.Script, []format.Remainder) {
	extensions := make(map[string]json.RawMessage)
	for _, row := range rows {
		if row.Owner == format.OwnerWork && (row.Namespace == scriptsKey || row.Namespace == modulesKey) {
			extensions[row.Namespace] = row.Payload
		}
	}
	held := card{
		fields:  map[string]json.RawMessage{extensionsKey: keys.Must(extensions)},
		modules: keys.Object(extensions[modulesKey]),
	}
	scripts, kept := held.readScripts()
	held.dropScripts(extensions)
	for namespace, payload := range extensions {
		kept = append(kept, format.Remainder{Owner: format.OwnerWork, Namespace: namespace, Payload: payload})
	}
	return scripts, kept
}
