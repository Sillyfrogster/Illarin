package character

import (
	"archive/zip"
	"encoding/json"
	"fmt"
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
	return keys.Object(keys.Object(m[bindingsKey])[id])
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
			return set.Images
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
	held := make(map[string]string)
	for _, entry := range keptModules(work.Preserved).looks() {
		held[entry.ID] = archivePath(entry.Path)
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
		if !stored || item.Look == nil {
			continue
		}
		entry, valid := ArchivedMemberName(MemberNamespace + held[item.Look.FileID])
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

func (m modules) putLooks(work format.ExportWork, looks []writtenLook, members []archivedFile) bool {
	marked := slices.IndexFunc(work.Preserved, func(row format.Remainder) bool { return row.Namespace == mainGreetingKey })
	if len(looks) == 0 && marked < 0 {
		return false
	}
	greetings := greetingsIn(work.Parts)
	number := func(id uuid.UUID) json.RawMessage {
		at := slices.IndexFunc(greetings, func(item part.TextItem) bool { return item.ID == id })
		if at < 0 {
			return json.RawMessage(`null`)
		}
		return keys.Must(at)
	}
	bindings := keys.Object(m[bindingsKey])
	if bindings == nil {
		bindings = make(map[string]json.RawMessage)
	}
	if main := m.binding(mainLook); main != nil {
		if _, bound := boundGreeting(main); bound {
			main[greetingKey] = json.RawMessage(`null`)
			if marked >= 0 {
				main[greetingKey] = number(work.Preserved[marked].OwnerID)
			}
			bindings[mainLook] = keys.Must(main)
		}
	}
	if len(looks) > 0 {
		m.putLookEntries(looks, members)
	}
	for _, one := range looks {
		look := one.item.Look
		id := lookID(one.item)
		binding := m.binding(id)
		if binding == nil {
			binding = make(map[string]json.RawMessage)
		}
		for _, field := range lookTexts {
			switch text := *field.of(look); text {
			case m.boundText(field.key, binding[field.key]):
			case "":
				binding[field.key] = json.RawMessage(`null`)
			default:
				binding[field.key] = keys.Must(m.addLookText(field.key, one.item, text))
			}
		}
		if look.Greeting != nil {
			binding[greetingKey] = number(*look.Greeting)
		}
		if len(binding) > 0 {
			bindings[id] = keys.Must(binding)
		}
	}
	if len(bindings) > 0 {
		m[bindingsKey] = keys.Must(bindings)
	}
	return true
}

func lookID(item part.ImageItem) string {
	if item.Look.FileID != "" {
		return item.Look.FileID
	}
	return item.ID.String()
}

func (m modules) addLookText(key string, item part.ImageItem, text string) string {
	fields := keys.Object(m[alternateFieldsKey])
	if fields == nil {
		fields = make(map[string]json.RawMessage)
	}
	added := lookText{ID: item.ID.String(), Label: item.Name, Content: text}
	fields[key] = keys.Must(append(modules(fields).list(key), keys.Must(added)))
	m[alternateFieldsKey] = keys.Must(fields)
	return added.ID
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
	m[otherCoversKey] = keys.Must(written)
}

func (l writtenLook) entry(raw json.RawMessage) json.RawMessage {
	var was lookEntry
	_ = json.Unmarshal(raw, &was)
	if was.ID == lookID(l.item) && was.Label == l.item.Name && archivePath(was.Path) == l.path {
		return raw
	}
	fields := keys.Object(raw)
	if fields == nil {
		fields = make(map[string]json.RawMessage)
	}
	fields["id"], fields["path"] = keys.Must(lookID(l.item)), keys.Must(l.path)
	if was.Label != l.item.Name {
		fields["label"] = keys.Must(l.item.Name)
	}
	return keys.Must(fields)
}

func HoldsLookText(namespace string) bool {
	return namespace == alternateFieldsKey || namespace == MemberNamespace+lumiverseModulesEntry
}

func LooseTexts(namespace string, payload []byte, parts []part.Part) []string {
	held := modules{alternateFieldsKey: payload}
	if namespace != alternateFieldsKey {
		held = keptModules([]format.Remainder{{Namespace: namespace, Payload: payload}})
	}
	used := make(map[string]bool)
	for _, item := range looksIn(parts) {
		if item.Look == nil {
			continue
		}
		binding := held.binding(item.Look.FileID)
		for _, field := range lookTexts {
			var id string
			if json.Unmarshal(binding[field.key], &id) == nil {
				used[field.key+id] = true
			}
		}
	}
	var loose []string
	for _, field := range lookTexts {
		for _, text := range held.textsFor(field.key) {
			if text.Content == "" || used[field.key+text.ID] {
				continue
			}
			name := field.role.Label()
			if text.Label != "" {
				name = text.Label + " (" + field.role.Label() + ")"
			}
			loose = append(loose, name)
		}
	}
	return loose
}
