package upload

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sort"
	"strconv"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

const (
	preservedSubject = "preserved_data"
	picturesSubject  = "pictures"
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

type subjectItems struct {
	label string
	items []versionItem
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
func compareContent(earlier, later []block.Block, names map[uuid.UUID]string) []ChangeGroup {
	before := contentSubjects(earlier, names)
	after := contentSubjects(later, names)
	groups := make([]ChangeGroup, 0, len(before)+len(after))
	for _, subject := range subjectOrder(before, after) {
		label := after[subject].label
		if label == "" {
			label = before[subject].label
		}
		groups = addGroup(groups, subject, label, compareItems(before[subject].items, after[subject].items))
	}
	return groups
}

func contentSubjects(blocks []block.Block, names map[uuid.UUID]string) map[string]subjectItems {
	subjects := make(map[string]subjectItems)
	for _, holder := range blocks {
		for _, element := range holder.Elements {
			if element.Content == nil {
				continue
			}
			subject := string(element.Type)
			if element.Role != "" {
				subject = string(element.Role)
			}
			held := subjects[subject]
			held.label = element.Label()
			held.items = append(held.items, elementItems(element, names)...)
			subjects[subject] = held
		}
	}
	return subjects
}

func subjectOrder(before, after map[string]subjectItems) []string {
	present := make(map[string]bool, len(before)+len(after))
	for subject := range before {
		present[subject] = true
	}
	for subject := range after {
		present[subject] = true
	}
	ordered := make([]string, 0, len(present))
	for _, role := range block.Roles() {
		if present[string(role)] {
			ordered = append(ordered, string(role))
			delete(present, string(role))
		}
	}
	rest := make([]string, 0, len(present))
	for subject := range present {
		rest = append(rest, subject)
	}
	sort.Strings(rest)
	return append(ordered, rest...)
}

func elementItems(element block.Element, names map[uuid.UUID]string) []versionItem {
	itemKey := func(id uuid.UUID) string {
		if stable, named := names[id]; named {
			return stable
		}
		return id.String()
	}
	switch held := element.Content.(type) {
	case block.Prose:
		return []versionItem{{key: proseKey(element), text: held.Text, body: held.Text}}
	case block.TextSet:
		return listItems(names, held.Texts, func(text block.TextItem) versionItem {
			return versionItem{key: itemKey(text.ID), name: text.Name, text: text.Text}
		})
	case block.DialogueSample:
		return listItems(names, held.Turns, func(turn block.DialogueTurn) versionItem {
			return versionItem{key: itemKey(turn.ID), name: turn.Speaker, text: turn.Text}
		})
	case block.ImageSet:
		return listItems(names, held.Images, func(image block.ImageItem) versionItem {
			return versionItem{key: itemKey(image.ID), name: image.Name, media: image.MediaID}
		})
	case block.FieldList:
		return listItems(names, held.Fields, func(field block.FieldItem) versionItem {
			return versionItem{key: itemKey(field.ID), name: field.Name, text: field.Value}
		})
	case block.LinkList:
		return listItems(names, held.Links, func(link block.LinkItem) versionItem {
			return versionItem{key: itemKey(link.ID), name: link.Label, text: link.URL}
		})
	case block.EntryTable:
		return listItems(names, held.Entries, func(entry block.Entry) versionItem {
			return versionItem{key: itemKey(entry.ID), name: entry.Name, text: entry.Text}
		})
	case block.PromptList:
		return append(
			listItems(names, held.Groups, func(group block.PromptGroup) versionItem {
				return versionItem{key: itemKey(group.ID), name: group.Name}
			}),
			listItems(names, held.Fragments, func(fragment block.PromptFragment) versionItem {
				return versionItem{
					key: itemKey(fragment.ID), name: fragment.Name,
					note: privacyNote(fragment), text: fragment.Text,
				}
			})...)
	case block.VariableSchema:
		return listItems(names, held.Variables, func(variable block.Variable) versionItem {
			return versionItem{
				key: itemKey(variable.ID), name: preferredName(variable.Label, variable.Name),
				text: settingValue(variable.Value),
			}
		})
	case block.SettingGroup:
		return listItems(names, held.Settings, func(setting block.Setting) versionItem {
			return versionItem{
				key: itemKey(setting.ID), name: preferredName(setting.Label, setting.Name),
				text: settingValue(setting.Value),
			}
		})
	case block.ScriptList:
		return listItems(names, held.Scripts, func(script block.Script) versionItem {
			return versionItem{key: itemKey(script.ID), name: script.Name, text: script.Find}
		})
	case block.ColorSet:
		items := make([]versionItem, 0, len(held.Modes))
		for _, mode := range held.Modes {
			items = append(items, listItems(names, mode.Colors, func(color block.Color) versionItem {
				return versionItem{
					key: itemKey(color.ID), name: preferredName(mode.Name+" "+color.Name, color.Name),
					text: color.Value,
				}
			})...)
		}
		return items
	case block.StylesheetSet:
		items := listItems(names, held.Stylesheets, func(sheet block.Stylesheet) versionItem {
			return versionItem{key: itemKey(sheet.ID), name: sheet.Name, text: sheet.CSS}
		})
		items = append(items, listItems(names, held.Files, func(file block.StylesheetFile) versionItem {
			return versionItem{key: itemKey(file.ID), name: file.Path}
		})...)
		if held.Global != "" {
			items = append(items, versionItem{
				key:  element.ID.String() + " global",
				name: "Global stylesheet", text: held.Global, body: held.Global,
			})
		}
		return items
	case block.RecordList:
		return listItems(names, held.Records, func(record block.LumiaRecord) versionItem {
			return versionItem{
				key: itemKey(record.ID), name: record.LumiaName, text: record.LumiaDefinition,
			}
		})
	default:
		return nil
	}
}

// privacyNote says when a prompt's wording is kept for allowed apps.
func privacyNote(fragment block.PromptFragment) string {
	if fragment.Private {
		return "private, for allowed apps"
	}
	return ""
}

func proseKey(element block.Element) string {
	if element.Role != "" {
		return string(element.Role)
	}
	return element.ID.String()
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

func settingValue(value *block.Value) string {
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
