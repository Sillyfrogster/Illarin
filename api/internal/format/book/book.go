package book

import (
	"cmp"
	"encoding/json"
	"math"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

type Layout int

const (
	// Card is also used by lorebooks that name no app
	Card Layout = iota
	SillyTavern
	Lumiverse
)

const (
	extensionsKey = "extensions"
)

// an empty name is a field the layout has no place for, and extended layouts read extensions first
type layout struct {
	// title is the field the app shows, and otherTitle one another tool may have used
	title, otherTitle                string
	keys, secondary, order           string
	enabled, disabled                string
	caseSensitive                    string
	exclude, prevent, delay, display string
	extended                         bool
	defaultOrder                     int
	selectiveDefault                 bool
}

var layouts = map[Layout]layout{
	Card: {
		title: "name", otherTitle: "comment",
		keys: "keys", secondary: "secondary_keys", order: "insertion_order", enabled: "enabled",
		caseSensitive: "case_sensitive", exclude: "exclude_recursion", prevent: "prevent_recursion",
		delay: "delay_until_recursion", display: "display_index", extended: true,
	},
	SillyTavern: {
		title: "comment", otherTitle: "name",
		keys: "key", secondary: "keysecondary", order: "order", disabled: "disable",
		caseSensitive: "caseSensitive", exclude: "excludeRecursion", prevent: "preventRecursion",
		delay: "delayUntilRecursion", display: "displayIndex", defaultOrder: 100, selectiveDefault: true,
	},
	Lumiverse: {
		title: "comment", otherTitle: "name",
		keys: "key", secondary: "keysecondary", order: "order_value", disabled: "disabled",
		caseSensitive: "case_sensitive", exclude: "exclude_recursion", prevent: "prevent_recursion",
		delay: "delay_until_recursion", defaultOrder: 100,
	},
}

// Kept is what a file said about an entry beyond the fields Illarin edits
type Kept struct {
	Layout Layout
	Fields map[string]json.RawMessage
}

// Read gives the entries in the order their app shows them
func Read(as Layout, payloads []json.RawMessage) ([]part.Entry, map[uuid.UUID]json.RawMessage) {
	named := layouts[as]
	type read struct {
		entry part.Entry
		place float64
	}
	found := make([]read, 0, len(payloads))
	kept := make(map[uuid.UUID]json.RawMessage)
	for index, payload := range payloads {
		one := read{entry: part.Entry{ID: part.NewItemID(), Enabled: true}, place: float64(index)}
		var fields map[string]json.RawMessage
		if json.Unmarshal(payload, &fields) != nil || fields == nil {
			kept[one.entry.ID] = payload
			found = append(found, one)
			continue
		}
		if place, listed := named.number(fields, named.display); listed {
			one.place = place
		}
		named.read(fields, &one.entry)
		if len(fields) > 0 {
			kept[one.entry.ID] = keys.Must(fields)
		}
		found = append(found, one)
	}
	slices.SortStableFunc(found, func(a, b read) int { return cmp.Compare(a.place, b.place) })
	entries := make([]part.Entry, len(found))
	for index, one := range found {
		entries[index] = one.entry
	}
	return entries, kept
}

// read leaves switches and places in fields, so an unedited one is written back as it came
func (l layout) read(fields map[string]json.RawMessage, entry *part.Entry) {
	l.readName(fields, entry)
	keys.Take(fields, l.keys, &entry.Keys)
	if keys.Take(fields, l.secondary, &entry.SecondaryKeys) && len(entry.SecondaryKeys) == 0 {
		entry.SecondaryKeys = nil
	}
	keys.Take(fields, "content", &entry.Text)
	entry.Order = l.defaultOrder
	keys.Take(fields, l.order, &entry.Order)
	if l.enabled != "" {
		keys.Take(fields, l.enabled, &entry.Enabled)
	} else {
		var disabled bool
		if keys.Take(fields, l.disabled, &disabled) {
			entry.Enabled = !disabled
		}
	}
	entry.Selective = l.selectiveDefault && len(entry.SecondaryKeys) > 0
	for _, one := range l.switches(entry) {
		if raw, held := l.value(fields, one.name); held {
			*one.on = switchedOn(raw)
		}
	}
	entry.Position = positions[l.position(fields)]
}

func (l layout) name(fields map[string]json.RawMessage) string {
	return cmp.Or(text(fields[l.title]), text(fields[l.otherTitle]))
}

// readName leaves both name fields in place when the name alone could not write them back
func (l layout) readName(fields map[string]json.RawMessage, entry *part.Entry) {
	entry.Name = l.name(fields)
	other := text(fields[l.otherTitle])
	_, held := fields[l.otherTitle]
	if entry.Name == "" || held && !l.extended || other != "" && other != entry.Name {
		return
	}
	for _, field := range []string{l.title, l.otherTitle} {
		var taken string
		keys.Take(fields, field, &taken)
	}
}

func text(raw json.RawMessage) string {
	var read string
	_ = json.Unmarshal(raw, &read)
	return read
}

type toggle struct {
	name            string
	on              *bool
	plain, extended bool
}

func (l layout) switches(entry *part.Entry) []toggle {
	return []toggle{
		{"constant", &entry.Constant, true, false},
		{"selective", &entry.Selective, true, false},
		{l.caseSensitive, &entry.CaseSensitive, true, l.extended},
		{l.exclude, &entry.Recursion.Exclude, !l.extended, l.extended},
		{l.prevent, &entry.Recursion.Prevent, !l.extended, l.extended},
		{l.delay, &entry.Recursion.DelayUntil, !l.extended, l.extended},
	}
}

// switchedOn also reads a switch written as a level, where 0 is off
func switchedOn(raw json.RawMessage) bool {
	var value any
	_ = json.Unmarshal(raw, &value)
	switch held := value.(type) {
	case bool:
		return held
	case float64:
		return held != 0
	default:
		return false
	}
}

func (l layout) value(fields map[string]json.RawMessage, name string) (json.RawMessage, bool) {
	if l.extended {
		if raw, held := keys.Object(fields[extensionsKey])[name]; held && !keys.IsNull(raw) {
			return raw, true
		}
	}
	raw, held := fields[name]
	return raw, held && !keys.IsNull(raw)
}

func (l layout) number(fields map[string]json.RawMessage, name string) (float64, bool) {
	raw, held := l.value(fields, name)
	var value float64
	if name == "" || !held || json.Unmarshal(raw, &value) != nil {
		return 0, false
	}
	return value, true
}

const (
	unplaced = -1
	before   = 0
	after    = 1
)

var positions = map[int]part.EntryPosition{
	before: part.BeforeCharacter, after: part.AfterCharacter,
}

func (l layout) position(fields map[string]json.RawMessage) int {
	if place, held := l.number(fields, "position"); held && place == math.Trunc(place) {
		return int(place)
	}
	var word string
	_ = json.Unmarshal(fields["position"], &word)
	switch word {
	case "before_char", "before_character":
		return before
	case "after_char", "after_character":
		return after
	default:
		return unplaced
	}
}

func Write(as Layout, entries []part.Entry, kept map[uuid.UUID]Kept) []map[string]json.RawMessage {
	named := layouts[as]
	written := make([]map[string]json.RawMessage, 0, len(entries))
	for _, entry := range entries {
		held := kept[entry.ID]
		fields := held.in(as)
		named.writeName(fields, entry.Name, layouts[held.Layout].name(held.Fields) != entry.Name)
		named.write(fields, entry)
		if as == Card {
			fillExtensions(fields)
		}
		written = append(written, fields)
	}
	named.renumber(written)
	if as == Card {
		renumberCards(written)
	}
	return written
}

func (l layout) write(fields map[string]json.RawMessage, entry part.Entry) {
	writeKeys(fields, l.keys, entry.Keys)
	writeKeys(fields, l.secondary, entry.SecondaryKeys)
	fields["content"] = keys.Must(entry.Text)
	fields[l.order] = keys.Must(entry.Order)
	if l.enabled != "" {
		fields[l.enabled] = keys.Must(entry.Enabled)
	} else {
		fields[l.disabled] = keys.Must(!entry.Enabled)
	}
	for _, one := range l.switches(&entry) {
		one.write(fields)
	}
	if _, held := fields["selective"]; !held && l.selectiveDefault {
		fields["selective"] = keys.Must(entry.Selective)
	}
	l.place(fields, entry.Position)
}

// writeName fills blank name fields, and changes a filled one only when the name was edited
func (l layout) writeName(fields map[string]json.RawMessage, name string, edited bool) {
	for _, field := range []string{l.title, l.otherTitle} {
		_, held := fields[field]
		switch {
		case !edited && text(fields[field]) != "" || !held && !l.extended && field == l.otherTitle:
		case name != "":
			fields[field] = keys.Must(name)
		case edited:
			delete(fields, field)
		}
	}
}

// write leaves a switch that already agrees, so a level or an unset one stays as it came
func (t toggle) write(fields map[string]json.RawMessage) {
	t.set(fields, t.plain)
	if !t.extended {
		return
	}
	extensions := keys.Object(fields[extensionsKey])
	if t.set(extensions, true) {
		fields[extensionsKey] = keys.Must(extensions)
	}
}

func (t toggle) set(fields map[string]json.RawMessage, add bool) bool {
	raw, held := fields[t.name]
	if held && switchedOn(raw) == *t.on || !held && (!*t.on || !add) {
		return false
	}
	fields[t.name] = keys.Must(*t.on)
	return true
}

var positionWords = map[int]string{before: "before_char", after: "after_char"}

// place leaves alone a deeper place stored without its word, which was read as after the character
func (l layout) place(fields map[string]json.RawMessage, wanted part.EntryPosition) {
	held := l.position(fields)
	if positions[held] == wanted {
		return
	}
	extensions := keys.Object(fields[extensionsKey])
	place := before
	if wanted == part.AfterCharacter {
		place = after
	}
	switch {
	case wanted == "":
		delete(fields, "position")
		delete(extensions, "position")
	case l.extended:
		if _, worded := fields["position"]; !worded && place == after && held > after {
			return
		}
		fields["position"] = keys.Must(positionWords[place])
		extensions["position"] = keys.Must(place)
	default:
		fields["position"] = keys.Must(place)
		return
	}
	if l.extended {
		putExtensions(fields, extensions)
	}
}

func putExtensions(fields, extensions map[string]json.RawMessage) {
	if len(extensions) == 0 {
		delete(fields, extensionsKey)
		return
	}
	fields[extensionsKey] = keys.Must(extensions)
}

func (l layout) renumber(written []map[string]json.RawMessage) {
	last, listed, ordered := math.Inf(-1), 0, true
	for _, fields := range written {
		place, held := l.number(fields, l.display)
		if held {
			listed++
			ordered = ordered && place > last
			last = place
		}
	}
	if listed == 0 || ordered && listed == len(written) {
		return
	}
	for index, fields := range written {
		if !l.extended {
			fields[l.display] = keys.Must(index)
			continue
		}
		extensions := keys.Object(fields[extensionsKey])
		extensions[l.display] = keys.Must(index)
		fields[extensionsKey] = keys.Must(extensions)
	}
}

// renumberCards gives every entry its own id, because SillyTavern keeps one entry for each
func renumberCards(written []map[string]json.RawMessage) {
	taken := make(map[string]bool, len(written))
	for _, fields := range written {
		if raw, held := fields["id"]; held {
			taken[string(raw)] = true
		}
	}
	if len(taken) == 0 || len(taken) == len(written) {
		return
	}
	for index, fields := range written {
		fields["id"] = keys.Must(index)
	}
}

func Entries(work format.ExportWork) []part.Entry {
	content, _ := work.Content(part.RoleLorebookEntries)
	table, _ := content.(part.EntryTable)
	return table.Entries
}

// writeKeys leaves keywords Illarin couldn't read as they came until someone adds some
func writeKeys(fields map[string]json.RawMessage, name string, words []string) {
	if raw, unread := fields[name]; len(words) == 0 && unread && !keys.IsNull(raw) {
		return
	}
	fields[name] = keys.Must(append([]string{}, words...))
}
