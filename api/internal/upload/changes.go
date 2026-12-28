package upload

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sort"
	"strconv"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

const (
	preservedSubject = "preserved_data"
	picturesSubject  = "pictures"
	preservedName    = "Other details"
	picturesName     = "Pictures"
)

func (s *Service) addressPictures(groups []ChangeGroup) {
	for _, group := range groups {
		for index, change := range group.Changes {
			if change.beforeMedia != nil {
				group.Changes[index].BeforeImage = s.works.ImageAddress(*change.beforeMedia, "thumb", false, false)
			}
			if change.afterMedia != nil {
				group.Changes[index].AfterImage = s.works.ImageAddress(*change.afterMedia, "thumb", false, false)
			}
		}
	}
}

func addGroup(groups []ChangeGroup, subject, label string, changes []Change) []ChangeGroup {
	if len(changes) == 0 {
		return groups
	}
	return append(groups, ChangeGroup{Subject: subject, Label: label, Changes: changes})
}

func textChange(name, before, after string) (Change, bool) {
	switch {
	case before == after:
		return Change{}, false
	case before == "":
		return Change{Type: ChangeAdded, Name: name, After: after}, true
	case after == "":
		return Change{Type: ChangeRemoved, Name: name, Before: before}, true
	default:
		return Change{Type: ChangeEdited, Name: name, Before: before, After: after}, true
	}
}

type versionItem struct {
	key   string
	name  string
	note  string
	text  string
	media uuid.UUID
	body  string
}

func (i versionItem) mediaRef() *uuid.UUID {
	if i.media == uuid.Nil {
		return nil
	}
	return &i.media
}

// compareContent matches items whose ids changed by the stable names given
func compareContent(earlier, later []part.Part, names map[uuid.UUID]string) []ChangeGroup {
	before := subjectsByRole(earlier, names)
	after := subjectsByRole(later, names)
	groups := make([]ChangeGroup, 0, len(before)+len(after))
	for _, role := range part.Roles() {
		groups = addGroup(groups, string(role), role.Label(), compareItems(before[role], after[role]))
	}
	return groups
}

func subjectsByRole(parts []part.Part, names map[uuid.UUID]string) map[part.Role][]versionItem {
	subjects := make(map[part.Role][]versionItem, len(parts))
	for _, one := range parts {
		subjects[one.Role] = itemsIn(one, names)
	}
	return subjects
}

func itemsIn(held part.Part, names map[uuid.UUID]string) []versionItem {
	itemKey := func(id uuid.UUID) string {
		if stable, named := names[id]; named {
			return stable
		}
		return id.String()
	}
	switch content := held.Content.(type) {
	case part.Prose:
		return []versionItem{{key: string(held.Role), text: content.Text, body: content.Text}}
	case part.TextSet:
		return listItems(names, content.Texts, func(text part.TextItem) versionItem {
			return versionItem{key: itemKey(text.ID), name: text.Name, text: text.Text}
		})
	case part.DialogueSample:
		return listItems(names, content.Turns, func(turn part.DialogueTurn) versionItem {
			return versionItem{key: itemKey(turn.ID), name: turn.Speaker, text: turn.Text}
		})
	case part.ImageSet:
		return listItems(names, content.Images, func(image part.ImageItem) versionItem {
			return versionItem{key: itemKey(image.ID), name: image.Name, media: image.MediaID}
		})
	case part.FieldList:
		return listItems(names, content.Fields, func(field part.FieldItem) versionItem {
			return versionItem{key: itemKey(field.ID), name: field.Name, text: field.Value}
		})
	case part.LinkList:
		return listItems(names, content.Links, func(link part.LinkItem) versionItem {
			return versionItem{key: itemKey(link.ID), name: link.Label, text: link.URL}
		})
	case part.EntryTable:
		return listItems(names, content.Entries, func(entry part.Entry) versionItem {
			return versionItem{key: itemKey(entry.ID), name: entry.Name, text: entry.Text}
		})
	case part.PromptList:
		return append(
			listItems(names, content.Groups, func(group part.PromptGroup) versionItem {
				return versionItem{key: itemKey(group.ID), name: group.Name}
			}),
			listItems(names, content.Fragments, func(fragment part.PromptFragment) versionItem {
				return versionItem{
					key: itemKey(fragment.ID), name: fragment.Name,
					note: privacyNote(fragment), text: fragment.Text,
				}
			})...)
	case part.VariableSchema:
		return listItems(names, content.Variables, func(variable part.Variable) versionItem {
			return versionItem{
				key: itemKey(variable.ID), name: preferredName(variable.Label, variable.Name),
				text: settingValue(variable.Value),
			}
		})
	case part.SettingGroup:
		return listItems(names, content.Settings, func(setting part.Setting) versionItem {
			return versionItem{
				key: itemKey(setting.ID), name: preferredName(setting.Label, setting.Name),
				text: settingValue(setting.Value),
			}
		})
	case part.ScriptList:
		return listItems(names, content.Scripts, func(script part.Script) versionItem {
			return versionItem{key: itemKey(script.ID), name: script.Name, text: script.Find}
		})
	case part.ColorSet:
		items := make([]versionItem, 0, len(content.Modes))
		for _, mode := range content.Modes {
			items = append(items, listItems(names, mode.Colors, func(color part.Color) versionItem {
				return versionItem{
					key: itemKey(color.ID), name: preferredName(mode.Name+" "+color.Name, color.Name),
					text: color.Value,
				}
			})...)
		}
		return items
	case part.StylesheetSet:
		items := listItems(names, content.Stylesheets, func(sheet part.Stylesheet) versionItem {
			return versionItem{key: itemKey(sheet.ID), name: sheet.Name, text: sheet.CSS}
		})
		items = append(items, listItems(names, content.Files, func(file part.StylesheetFile) versionItem {
			return versionItem{key: itemKey(file.ID), name: file.Path}
		})...)
		if content.Global != "" {
			items = append(items, versionItem{
				key:  held.ID.String() + " global",
				name: "Global stylesheet", text: content.Global, body: content.Global,
			})
		}
		return items
	case part.RecordList:
		items := listItems(names, content.Records, func(record part.LumiaRecord) versionItem {
			return versionItem{
				key: itemKey(record.ID), name: record.LumiaName, text: record.LumiaDefinition,
			}
		})
		items = append(items, carriedItems(content.LoomItems, "loomContent", "loomName")...)
		items = append(items, carriedItems(content.LoomTools, "prompt", "displayName", "toolName")...)
		return append(items, carriedItems(content.Scripts, "findRegex", "name")...)
	default:
		return nil
	}
}

// matched by name for want of an id
func carriedItems(list []json.RawMessage, text string, names ...string) []versionItem {
	items := make([]versionItem, 0, len(list))
	for _, raw := range list {
		var fields map[string]any
		if json.Unmarshal(raw, &fields) != nil {
			continue
		}
		called := ""
		for _, name := range names {
			if called == "" {
				called, _ = fields[name].(string)
			}
		}
		said, _ := fields[text].(string)
		items = append(items, versionItem{name: called, text: said, body: string(raw)})
	}
	return items
}

func privacyNote(fragment part.PromptFragment) string {
	if fragment.Private {
		return "private"
	}
	return ""
}

func listItems[T any](names map[uuid.UUID]string, list []T, describe func(T) versionItem) []versionItem {
	items := make([]versionItem, 0, len(list))
	for _, entry := range list {
		item := describe(entry)
		item.body = itemBody(entry, names)
		items = append(items, item)
	}
	return items
}

func itemBody(item any, names map[uuid.UUID]string) string {
	encoded, err := json.Marshal(item)
	if err != nil {
		return ""
	}
	var fields map[string]any
	if json.Unmarshal(encoded, &fields) != nil {
		return string(encoded)
	}
	delete(fields, "id")
	canonical, err := json.Marshal(work.SteadyIDs(fields, names))
	if err != nil {
		return string(encoded)
	}
	return string(canonical)
}

func preferredName(preferred, fallback string) string {
	if trimmed := strings.TrimSpace(preferred); trimmed != "" {
		return trimmed
	}
	return fallback
}

func settingValue(value *part.Value) string {
	switch {
	case value == nil:
		return ""
	case value.Text != nil:
		return *value.Text
	case value.Number != nil:
		return strconv.FormatFloat(*value.Number, 'g', -1, 64)
	case value.Boolean != nil:
		return strconv.FormatBool(*value.Boolean)
	default:
		return strings.Join(value.Strings, ", ")
	}
}

func compareItems(earlier, later []versionItem) []Change {
	partner := make([]int, len(later))
	for index := range partner {
		partner[index] = -1
	}
	taken := make([]bool, len(earlier))
	matchItems(earlier, later, taken, partner, func(item versionItem) string { return item.key })
	matchItems(earlier, later, taken, partner, func(item versionItem) string { return item.body })
	matchItems(earlier, later, taken, partner, func(item versionItem) string { return item.name })
	changes := make([]Change, 0, len(later))
	for index, item := range later {
		if partner[index] < 0 {
			changes = append(changes, Change{
				Type: ChangeAdded, Name: item.name, Note: item.note,
				After: item.text, afterMedia: item.mediaRef(),
			})
			continue
		}
		was := earlier[partner[index]]
		if was.body == item.body {
			continue
		}
		changes = append(changes, editedItem(was, item))
	}
	for index, item := range earlier {
		if !taken[index] {
			changes = append(changes, Change{
				Type: ChangeRemoved, Name: item.name, Note: item.note,
				Before: item.text, beforeMedia: item.mediaRef(),
			})
		}
	}
	return changes
}

func matchItems(earlier, later []versionItem, taken []bool, partner []int, key func(versionItem) string) {
	available := make(map[string][]int, len(earlier))
	for index, item := range earlier {
		if !taken[index] && key(item) != "" {
			available[key(item)] = append(available[key(item)], index)
		}
	}
	for index, item := range later {
		if partner[index] >= 0 || key(item) == "" {
			continue
		}
		waiting := available[key(item)]
		if len(waiting) == 0 {
			continue
		}
		partner[index] = waiting[0]
		taken[waiting[0]] = true
		available[key(item)] = waiting[1:]
	}
}

func editedItem(was, now versionItem) Change {
	if was.name == "" && now.name == "" && was.media == uuid.Nil && now.media == uuid.Nil {
		if change, changed := textChange("", was.text, now.text); changed {
			return change
		}
	}
	edited := Change{Type: ChangeEdited, Name: now.name}
	if was.note != now.note {
		edited.Note = now.note
		if edited.Note == "" {
			edited.Note = "no longer private"
		}
	}
	if was.name != now.name {
		edited.PreviousName = was.name
	}
	if was.text != now.text {
		edited.Before, edited.After = was.text, now.text
	}
	if was.media != now.media {
		edited.beforeMedia, edited.afterMedia = was.mediaRef(), now.mediaRef()
	}
	return edited
}

func comparePreserved(earlier, later []work.VersionPreserved) []Change {
	before := preservedDigests(earlier)
	after := preservedDigests(later)
	namespaces := make([]string, 0, len(before)+len(after))
	for namespace := range before {
		namespaces = append(namespaces, namespace)
	}
	for namespace := range after {
		if _, shared := before[namespace]; !shared {
			namespaces = append(namespaces, namespace)
		}
	}
	sort.Strings(namespaces)
	changes := make([]Change, 0, len(namespaces))
	for _, namespace := range namespaces {
		was, held := before[namespace]
		now, holds := after[namespace]
		switch {
		case !held:
			changes = append(changes, Change{Type: ChangeAdded, Name: format.PreservedLabel(namespace)})
		case !holds:
			changes = append(changes, Change{Type: ChangeRemoved, Name: format.PreservedLabel(namespace)})
		case was != now:
			changes = append(changes, Change{Type: ChangeEdited, Name: format.PreservedLabel(namespace)})
		}
	}
	return changes
}

// sameSpacing is needed because published copies and drafts differ in spacing and key order
func sameSpacing(payload string) string {
	decoder := json.NewDecoder(strings.NewReader(payload))
	decoder.UseNumber()
	var held any
	if err := decoder.Decode(&held); err != nil {
		return payload
	}
	written, err := json.Marshal(held)
	if err != nil {
		return payload
	}
	return string(written)
}

// preservedDigests leaves out who owns each piece, because a new file gives every entry a new id
func preservedDigests(preserved []work.VersionPreserved) map[string]string {
	keyed := make(map[string][]string)
	for _, item := range preserved {
		keyed[item.Namespace] = append(keyed[item.Namespace],
			item.Owner+"\x00"+sameSpacing(item.Payload))
	}
	digests := make(map[string]string, len(keyed))
	for namespace, entries := range keyed {
		sort.Strings(entries)
		sum := sha256.Sum256([]byte(strings.Join(entries, "\x00")))
		digests[namespace] = hex.EncodeToString(sum[:])
	}
	return digests
}
