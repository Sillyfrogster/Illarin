package character

import (
	"archive/zip"
	"encoding/json"
	"fmt"
	"maps"
	"path"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const (
	bindingsKey     = "avatar_bindings"
	greetingKey     = "greeting_index"
	mainLook        = "primary"
	mainGreetingKey = "lumiverse_main_greeting"
)

var lookTexts = []struct {
	key  string
	role part.Role
	of   func(*part.Look) *string
}{
	{"description", part.RoleDescription, func(look *part.Look) *string { return &look.Description }},
	{"personality", part.RolePersonality, func(look *part.Look) *string { return &look.Personality }},
	{"scenario", part.RoleScenario, func(look *part.Look) *string { return &look.Scenario }},
}

type lookEntry struct {
	ID    string `json:"id"`
	Label string `json:"label"`
	Path  string `json:"path"`
}

// Lumiverse names a look without an id by its place in the list
func (m modules) looks() []lookEntry {
	listed := m.list(otherCoversKey)
	entries := make([]lookEntry, len(listed))
	seen := make(map[string]bool)
	for at, raw := range listed {
		_ = json.Unmarshal(raw, &entries[at])
		if entries[at].ID == "" || seen[entries[at].ID] {
			entries[at].ID = fmt.Sprintf("alternate-avatar-%d", at+1)
		}
		seen[entries[at].ID] = true
	}
	return entries
}

type lookText struct {
	ID      string `json:"id"`
	Label   string `json:"label"`
	Content string `json:"content"`
}

func (m modules) textsFor(key string) []lookText {
	listed := modules(keys.Object(m[alternateFieldsKey])).list(key)
	texts := make([]lookText, len(listed))
	for at, raw := range listed {
		_ = json.Unmarshal(raw, &texts[at])
	}
	return texts
}

func (m modules) binding(id string) map[string]json.RawMessage {
	return m.bindings()[id]
}

func (m modules) boundText(key string, bound json.RawMessage) string {
	var id string
	if json.Unmarshal(bound, &id) != nil || id == "" {
		return ""
	}
	for _, text := range m.textsFor(key) {
		if text.ID == id {
			return text.Content
		}
	}
	return ""
}

func boundGreeting(binding map[string]json.RawMessage) (int, bool) {
	var index *int
	if json.Unmarshal(binding[greetingKey], &index) != nil || index == nil || *index < 0 {
		return 0, false
	}
	return *index, true
}

// greetings can have moved since the file was read
func greetingAt(index int, now, before []part.TextItem) *uuid.UUID {
	said := func(text string) func(part.TextItem) bool {
		return func(item part.TextItem) bool { return item.Text == text }
	}
	if index < len(before) {
		if moved := slices.IndexFunc(now, said(before[index].Text)); moved >= 0 {
			id := now[moved].ID
			return &id
		}
	}
	if index >= len(now) || slices.ContainsFunc(before, said(now[index].Text)) {
		return nil
	}
	id := now[index].ID
	return &id
}

func (m modules) lookOf(entry lookEntry, now, before []part.TextItem) *part.Look {
	look := &part.Look{FileID: entry.ID}
	binding := m.binding(entry.ID)
	for _, one := range lookTexts {
		*one.of(look) = m.boundText(one.key, binding[one.key])
	}
	if index, bound := boundGreeting(binding); bound {
		look.Greeting = greetingAt(index, now, before)
	}
	return look
}

func (m modules) mainGreeting(now, before []part.TextItem) []format.Remainder {
	index, bound := boundGreeting(m.binding(mainLook))
	if !bound {
		return nil
	}
	greeting := greetingAt(index, now, before)
	if greeting == nil {
		return nil
	}
	return []format.Remainder{{
		Owner: format.OwnerItem, OwnerID: *greeting, Namespace: mainGreetingKey, Payload: []byte(`{}`),
	}}
}

func greetingsIn(parts []part.Part) []part.TextItem {
	for _, one := range parts {
		if set, ok := one.Content.(part.TextSet); ok && one.Role == part.RoleGreetings {
			return set.Texts
		}
	}
	return nil
}

func looksIn(parts []part.Part) []part.ImageItem {
	for _, one := range parts {
		if set, ok := one.Content.(part.ImageSet); ok && one.Role == part.RoleLooks {
			return slices.DeleteFunc(slices.Clone(set.Images), func(item part.ImageItem) bool { return item.Look == nil })
		}
	}
	return nil
}

func archivedLooks(held modules, file format.Inspection, parts []part.Part) []format.Media {
	var found []format.Media
	for _, entry := range held.looks() {
		if image, listed := archivedImage(file, entry.Path); listed {
			found = append(found, format.Media{
				Role: media.AvatarAlt, ImageID: image, PartRole: part.RoleLooks, Name: entry.Label,
				Look: held.lookOf(entry, greetingsIn(parts), nil),
			})
		}
	}
	return found
}

func KeptLooks(rows []format.Remainder, parts, before []part.Part) ([]KeptPicture, []format.Remainder) {
	held := make(map[string]format.Remainder)
	for _, row := range rows {
		if name, archived := ArchivedMemberName(row.Namespace); archived {
			held[archivePath(name)] = row
		}
	}
	modules := keptModules(rows)
	var found []KeptPicture
	for _, entry := range modules.looks() {
		row, kept := held[archivePath(entry.Path)]
		if data, readable := ArchivedMember(row.Payload); kept && readable {
			found = append(found, KeptPicture{
				Namespace: row.Namespace, Role: media.AvatarAlt, PartRole: part.RoleLooks, Name: entry.Label,
				Look: modules.lookOf(entry, greetingsIn(parts), greetingsIn(before)), Bytes: data,
			})
		}
	}
	return found, modules.mainGreeting(greetingsIn(parts), greetingsIn(before))
}

type writtenLook struct {
	item part.ImageItem
	path string
}

// a look keeps the path it had in the file
func writtenLooks(work format.ExportWork, files, members []archivedFile) ([]writtenLook, []archivedFile) {
	held := make(map[string]lookEntry)
	for _, entry := range keptModules(work.Preserved).looks() {
		held[entry.ID] = entry
	}
	taken := make(map[string]bool)
	for _, file := range slices.Concat(files, members) {
		taken[file.path] = true
	}
	own := make(map[string]bool)
	var looks []writtenLook
	var added []archivedFile
	for index, item := range looksIn(work.Parts) {
		picture, stored := work.Images[item.MediaID]
		if !stored {
			continue
		}
		was, known := held[item.Look.FileID]
		if item.Name == "" && (!known || was.Label != "") {
			item.Name = fmt.Sprintf("Look %d", index+2)
		}
		entry, valid := ArchivedMemberName(MemberNamespace + archivePath(was.Path))
		if valid && own[entry] {
			looks = append(looks, writtenLook{item: item, path: entry})
			continue
		}
		for next := index + 1; !valid || taken[entry]; next++ {
			entry, valid = path.Join(archiveFolder(iconFileType),
				fmt.Sprintf("look-%d.%s", next, mediaExtension(picture.MediaType))), true
		}
		taken[entry], own[entry] = true, true
		looks = append(looks, writtenLook{item: item, path: entry})
		added = append(added, archivedFile{path: entry, method: zip.Store, media: picture})
	}
	return looks, added
}

func lookItems(looks []writtenLook) []part.ImageItem {
	items := make([]part.ImageItem, len(looks))
	for at, one := range looks {
		items[at] = one.item
	}
	return items
}

func (m modules) removedLooks(rows []format.Remainder, parts []part.Part) map[string]bool {
	left := make(map[string]bool)
	for _, item := range looksIn(parts) {
		left[lookID(item)] = true
	}
	archived := make(map[string]bool)
	for _, row := range rows {
		if name, member := ArchivedMemberName(row.Namespace); member {
			archived[archivePath(name)] = true
		}
	}
	hasLooks := slices.ContainsFunc(parts, func(one part.Part) bool { return one.Role == part.RoleLooks })
	removed := make(map[string]bool)
	for _, entry := range m.looks() {
		if hasLooks && !left[entry.ID] && !archived[archivePath(entry.Path)] {
			removed[entry.ID] = true
		}
	}
	return removed
}

func (m modules) putLooks(work format.ExportWork, looks []writtenLook, members []archivedFile) bool {
	marked := slices.IndexFunc(work.Preserved, func(row format.Remainder) bool { return row.Namespace == mainGreetingKey })
	removed := m.removedLooks(work.Preserved, work.Parts)
	if len(looks) == 0 && marked < 0 && len(removed) == 0 {
		return false
	}
	known := make(map[string]bool)
	for _, entry := range m.looks() {
		known[entry.ID] = true
	}
	before := m.bindings()
	m.putLookTexts(work.Preserved, lookItems(looks), removed)
	greetings := greetingsIn(work.Parts)
	number := func(id uuid.UUID) json.RawMessage {
		at := slices.IndexFunc(greetings, func(item part.TextItem) bool { return item.ID == id })
		if at < 0 {
			return unbound
		}
		return keys.Must(at)
	}
	bindings := m.bindings()
	if main := bindings[mainLook]; main != nil && (len(looks) > 0 || marked >= 0) {
		if _, bound := boundGreeting(main); bound {
			main[greetingKey] = unbound
			if marked >= 0 {
				main[greetingKey] = number(work.Preserved[marked].OwnerID)
			}
		}
	}
	if len(looks) > 0 || len(removed) > 0 {
		m.putLookEntries(looks, members)
	}
	all, made := []string{mainLook}, []string{}
	for _, one := range looks {
		id := lookID(one.item)
		if all = append(all, id); !known[id] {
			made = append(made, id)
		}
		index, bound := boundGreeting(bindings[id])
		switch greeting := one.item.Look.Greeting; {
		case greeting != nil:
			bindings.bind(id, greetingKey, number(*greeting))
		case bound && index < len(greetings):
			bindings.bind(id, greetingKey, unbound)
		}
	}
	if len(made) > 0 {
		made = append(made, mainLook)
	}
	for _, key := range []string{"description", "personality", "scenario", greetingKey} {
		switch {
		case !bindings.uses(key):
		case before.uses(key):
			bindings.fill(key, made)
		default:
			bindings.fill(key, all)
		}
	}
	m.putBindings(bindings)
	return true
}

func lookID(item part.ImageItem) string {
	if item.Look.FileID != "" {
		return item.Look.FileID
	}
	return item.ID.String()
}

var unbound = json.RawMessage(`null`)

type lookBindings map[string]map[string]json.RawMessage

func (m modules) bindings() lookBindings {
	bindings := make(lookBindings)
	for id, raw := range keys.Object(m[bindingsKey]) {
		bindings[id] = keys.Object(raw)
	}
	return bindings
}

func (m modules) putBindings(bindings lookBindings) {
	if len(bindings) > 0 {
		m[bindingsKey] = keys.Must(bindings)
	} else {
		delete(m, bindingsKey)
	}
}

func (b lookBindings) bind(id, key string, to json.RawMessage) {
	if b[id] == nil {
		b[id] = make(map[string]json.RawMessage)
	}
	b[id][key] = to
}

func (b lookBindings) users(key, textID string) int {
	count := 0
	for _, fields := range b {
		var id string
		if json.Unmarshal(fields[key], &id) == nil && id == textID {
			count++
		}
	}
	return count
}

func (b lookBindings) uses(key string) bool {
	for _, fields := range b {
		if !blank(fields[key]) {
			return true
		}
	}
	return false
}

// Lumiverse keeps the last look's text for any field left out
func (b lookBindings) fill(key string, ids []string) {
	for _, id := range ids {
		if _, set := b[id][key]; !set {
			b.bind(id, key, unbound)
		}
	}
}

func (m modules) putLookTexts(rows []format.Remainder, looks []part.ImageItem, removed map[string]bool) {
	bindings, before := m.bindings(), m.bindings()
	for id := range removed {
		delete(bindings, id)
	}
	for _, item := range looks {
		id := lookID(item)
		for _, field := range lookTexts {
			switch text := *field.of(item.Look); text {
			case m.boundText(field.key, bindings[id][field.key]):
			case "":
				bindings.bind(id, field.key, unbound)
			default:
				m.addCardTexts(rows)
				bindings.bind(id, field.key, keys.Must(m.lookTextID(field.key, item, text, bindings)))
			}
		}
	}
	fields := keys.Object(m[alternateFieldsKey])
	for _, field := range lookTexts {
		texts := m.textsFor(field.key)
		var left []json.RawMessage
		for at, raw := range modules(fields).list(field.key) {
			if id := texts[at].ID; before.users(field.key, id) == 0 || bindings.users(field.key, id) > 0 {
				left = append(left, raw)
			}
		}
		if len(left) == len(texts) {
			continue
		}
		if fields[field.key] = keys.Must(left); len(left) == 0 {
			delete(fields, field.key)
		}
		if m[alternateFieldsKey] = keys.Must(fields); len(fields) == 0 {
			delete(m, alternateFieldsKey)
		}
	}
	m.putBindings(bindings)
}

// Lumiverse drops the card's own list when the archive has one
func (m modules) addCardTexts(rows []format.Remainder) {
	for _, row := range rows {
		if row.Owner == format.OwnerWork && row.Namespace == alternateFieldsKey {
			fields := keys.Object(row.Payload)
			maps.Copy(fields, keys.Object(m[alternateFieldsKey]))
			m[alternateFieldsKey] = keys.Must(fields)
		}
	}
}

func (m modules) lookTextID(key string, item part.ImageItem, text string, bindings lookBindings) string {
	fields := keys.Object(m[alternateFieldsKey])
	listed, texts := modules(fields).list(key), m.textsFor(key)
	taken := make(map[string]bool)
	for _, one := range texts {
		if one.ID != "" && one.Content == text {
			return one.ID
		}
		taken[one.ID] = true
	}
	var bound string
	_ = json.Unmarshal(bindings[lookID(item)][key], &bound)
	if at := slices.IndexFunc(texts, func(one lookText) bool { return one.ID == bound }); bound != "" && at >= 0 && bindings.users(key, bound) == 1 {
		edited := keys.Object(listed[at])
		edited["content"] = keys.Must(text)
		listed[at] = keys.Must(edited)
	} else {
		bound = item.ID.String()
		for next := 2; taken[bound]; next++ {
			bound = fmt.Sprintf("%s-%d", item.ID, next)
		}
		listed = append(listed, keys.Must(lookText{ID: bound, Label: item.Name, Content: text}))
	}
	fields[key] = keys.Must(listed)
	m[alternateFieldsKey] = keys.Must(fields)
	return bound
}

// a look whose picture can't be opened keeps its place in the list
func (m modules) putLookEntries(looks []writtenLook, members []archivedFile) {
	raw := make(map[string]json.RawMessage)
	inWork := make(map[string]bool)
	for _, one := range looks {
		inWork[lookID(one.item)] = true
	}
	held := m.looks()
	listed := m.list(otherCoversKey)
	for at, entry := range held {
		raw[entry.ID] = listed[at]
	}
	waiting := looks
	var written []json.RawMessage
	next := func() {
		written = append(written, waiting[0].entry(raw[lookID(waiting[0].item)]))
		waiting = waiting[1:]
	}
	for at, entry := range held {
		switch {
		case inWork[entry.ID] && len(waiting) > 0:
			next()
		case !inWork[entry.ID] && slices.ContainsFunc(members, func(file archivedFile) bool {
			return archivePath(file.path) == archivePath(entry.Path)
		}):
			written = append(written, listed[at])
		}
	}
	for len(waiting) > 0 {
		next()
	}
	if m[otherCoversKey] = keys.Must(written); len(written) == 0 {
		delete(m, otherCoversKey)
	}
}

func (l writtenLook) entry(raw json.RawMessage) json.RawMessage {
	var was lookEntry
	_ = json.Unmarshal(raw, &was)
	if was.ID == lookID(l.item) && was.Label == l.item.Name && archivePath(was.Path) == l.path {
		return raw
	}
	fields := keys.Object(raw)
	fields["id"], fields["path"] = keys.Must(lookID(l.item)), keys.Must(l.path)
	if was.Label != l.item.Name {
		fields["label"] = keys.Must(l.item.Name)
	}
	return keys.Must(fields)
}

func HoldsLookText(namespace string) bool {
	return namespace == alternateFieldsKey || namespace == MemberNamespace+lumiverseModulesEntry
}

type LooseText struct {
	Role part.Role
	Name string
	Text string
}

func LooseTexts(namespace string, rows []format.Remainder, parts []part.Part) []LooseText {
	kept := keptModules(rows)
	held := kept
	for _, row := range rows {
		if namespace == alternateFieldsKey && row.Namespace == namespace {
			held = modules{alternateFieldsKey: row.Payload}
		}
	}
	bindings := kept.bindings()
	removed := kept.removedLooks(rows, parts)
	used := func(key string, of func(*part.Look) *string, text lookText) bool {
		wears := func(id string) bool {
			var bound string
			return json.Unmarshal(bindings[id][key], &bound) == nil && bound == text.ID
		}
		return slices.ContainsFunc(looksIn(parts), func(item part.ImageItem) bool {
			return *of(item.Look) == text.Content || wears(lookID(item))
		}) || slices.ContainsFunc(slices.Collect(maps.Keys(removed)), wears)
	}
	var loose []LooseText
	for _, field := range lookTexts {
		for _, text := range held.textsFor(field.key) {
			if text.Content != "" && !used(field.key, field.of, text) {
				loose = append(loose, LooseText{Role: field.role, Name: text.Label, Text: text.Content})
			}
		}
	}
	return loose
}
