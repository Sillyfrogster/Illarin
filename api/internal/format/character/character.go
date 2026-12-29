package character

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const Type = "character"

var labels = map[string]string{
	V2:    "Character Card V2",
	V3:    "Character Card V3",
	CharX: "CharX",
}

func declaration(id string) format.Declaration {
	recognition := []format.Recognition{{
		Type:       format.RecognitionMarker,
		Containers: []format.Container{format.JSON, format.PNG, format.JPEG, format.WebP, format.GIF},
		Path:       []string{"spec"}, Values: []string{id},
	}}
	if id == V2 {
		recognition[0].SupersededBy = []string{V3}
		recognition = append(recognition, format.Recognition{
			Type: format.RecognitionShape, LegacyOnly: true,
			Containers: []format.Container{format.JSON, format.PNG, format.JPEG, format.WebP, format.GIF},
			Required: map[string]format.ValueType{
				"name": format.ValueString, "description": format.ValueString,
				"personality": format.ValueString, "scenario": format.ValueString,
				"first_mes": format.ValueString,
			},
		})
	}
	if id == CharX {
		recognition = []format.Recognition{{
			Type: format.RecognitionMarker, Containers: []format.Container{format.ZIP},
			Path: []string{"spec"}, Values: []string{V3},
		}}
	}
	roles := make(map[part.Role]format.DirectionalRoleSupport)
	for _, role := range []part.Role{
		part.RoleDescription, part.RolePersonality, part.RoleScenario,
		part.RoleGroupGreetings, part.RoleSystemPrompt,
		part.RolePostHistoryInstructions, part.RoleCreatorNotes,
		part.RoleLorebookEntries, part.RoleRegexScripts, part.RoleExampleDialogue,
		part.RoleGallery, part.RoleExpressions, part.RoleLooks,
	} {
		roles[role] = format.DirectionalRoleSupport{
			Read:  format.RoleSupport{Grade: format.SupportFull},
			Write: format.RoleSupport{Grade: format.SupportFull},
		}
	}
	roles[part.RoleGreetings] = format.DirectionalRoleSupport{
		Read: format.RoleSupport{Grade: format.SupportFull},
		Write: format.RoleSupport{
			Grade: format.SupportPartial,
			Condition: &format.ContentCondition{
				Description: "a name written on a greeting, because a card holds greetings as plain text",
				Matches:     hasNamedText,
			},
		},
	}
	if id == V2 {
		for _, role := range []part.Role{
			part.RoleGroupGreetings, part.RoleGallery, part.RoleExpressions,
		} {
			roles[role] = format.DirectionalRoleSupport{
				Read:  format.RoleSupport{Grade: format.SupportNone},
				Write: format.RoleSupport{Grade: format.SupportNone},
			}
		}
	}
	if id == V3 {
		for _, role := range []part.Role{part.RoleGallery, part.RoleExpressions} {
			roles[role] = format.DirectionalRoleSupport{
				Read:  format.RoleSupport{Grade: format.SupportNone},
				Write: format.RoleSupport{Grade: format.SupportFull},
			}
		}
	}
	if id != V2 {
		expressions := roles[part.RoleExpressions]
		expressions.Write.Grade = format.SupportPartial
		expressions.Write.Condition = &format.ContentCondition{
			Description: "an expression with no name, because apps match each expression to a mood by its name",
			Matches:     hasUnnamedImage,
		}
		roles[part.RoleExpressions] = expressions
	}
	if id == V3 {
		for _, role := range []part.Role{part.RoleGallery, part.RoleExpressions} {
			pictures := roles[role]
			pictures.Write.Unshown = true
			roles[role] = pictures
		}
	}
	if id != CharX {
		roles[part.RoleLooks] = format.DirectionalRoleSupport{
			Read:  format.RoleSupport{Grade: format.SupportNone},
			Write: format.RoleSupport{Grade: format.SupportNone},
		}
	}
	consumedKeys := []string{
		"name", "character_version", "creator", "description",
		"personality", "scenario", "first_mes", "alternate_greetings",
		"mes_example", "system_prompt", "post_history_instructions",
		"creator_notes", "character_book",
	}
	if id != V2 {
		consumedKeys = append(consumedKeys, "group_only_greetings")
	}
	header := []format.HeaderField{
		format.HeaderName, format.HeaderCreditedAuthor, format.HeaderWorkVersion,
	}
	if id != V2 {
		header = append(header, format.HeaderNickname)
	}
	keptLosses := map[string]func([]format.Remainder) []format.KeptLoss{V2: olderCardLosses, V3: cardLosses}
	return format.Declaration{
		ID: id, Label: labels[id], Type: Type,
		Direction:   format.Direction{Read: true, Write: true},
		Recognition: recognition, Roles: roles, Header: header, WritesCover: true,
		Limits: format.ContentLimits{
			PayloadBytes: part.MaxPayloadBytes, CollectionItems: part.MaxCollectionItems,
			ItemBytes: part.MaxItemBytes, ArchiveFiles: maxArchiveFiles,
		},
		ConsumedKeys: consumedKeys,
		Boilerplate: []format.Boilerplate{
			{Namespace: "depth_prompt", Path: []string{"prompt"}},
			{Namespace: "world"},
			{Namespace: mainGreetingKey, Path: []string{"text"}},
			{Namespace: missingLooksKey, Path: []string{"text"}},
			{Namespace: "fav"},
			{Namespace: "talkativeness", Unchosen: []string{"0.5"}},
		},
		Preservation: format.PreservationDeclaration{
			Body: cardNamespace, Container: []string{extensionsKey},
		},
		TestedOriginalFormats:    []string{V2, V3, CharX, format.OriginalFormatIllarin, format.OriginalFormatV1},
		PreservesOriginalFormats: []string{format.OriginalFormatV1},
		KeptLosses:               keptLosses[id],
	}
}

type card struct {
	fields  map[string]json.RawMessage
	modules modules
	bundled bool
}

func readCard(file format.Inspection, match format.Match, implemented int, moduleID string) (card, error) {
	payload, ok := match.Payload(file)
	if !ok {
		return card{}, fmt.Errorf("%s payload: the matched payload is missing", moduleID)
	}
	if err := readableVersion(payload, implemented); err != nil {
		return card{}, fmt.Errorf("%s spec_version: %w", moduleID, err)
	}
	fields, ok := Fields(file, match)
	if !ok {
		return card{}, fmt.Errorf("%s data: missing or not an object", moduleID)
	}
	read := card{fields: fields}
	read.modules = keys.Object(read.extensions()[modulesKey])
	return read, nil
}

func readableVersion(payload format.Payload, implemented int) error {
	declared, ok := payload.String("spec_version")
	if !ok || declared == "" {
		return nil
	}
	text, _, _ := strings.Cut(declared, ".")
	major, err := strconv.Atoi(text)
	if err != nil {
		return fmt.Errorf("spec_version %q is not a version", declared)
	}
	if major > implemented {
		return format.UnsupportedVersion(
			fmt.Errorf("spec_version %q is past version %d", declared, implemented),
		)
	}
	return nil
}

func (c card) parsed(formatID string, pictures []format.Media) (format.Parsed, error) {
	for _, required := range []string{"description", "first_mes"} {
		if raw, present := c.fields[required]; present {
			var value string
			if err := json.Unmarshal(raw, &value); err != nil {
				return format.Parsed{}, fmt.Errorf(
					"%s could not read %s: expected a string", formatID, required,
				)
			}
		}
	}
	book := c.lorebook()
	parts, spacing := c.parts(formatID, book)
	remainder := append(c.remainder(formatID, book, parts), spacing...)
	return format.Parsed{
		Type:      Type,
		Format:    formatID,
		Tags:      c.tags(),
		Media:     pictures,
		CreatedAt: c.createdAt(),
		Header: format.Header{
			Name: c.name(), Blurb: c.blurb(),
			WorkVersion:    c.text("character_version"),
			CreditedAuthor: c.text("creator"), Nickname: c.text("nickname"),
		},
		Parts:     parts,
		Remainder: remainder,
	}, nil
}

func (c card) remainder(
	formatID string,
	book lorebook,
	parts []part.Part,
) []format.Remainder {
	consumed := c.consumed(formatID, book)
	extensions := c.extensions()
	remainder := make([]format.Remainder, 0, len(extensions)+2)

	body := make(map[string]json.RawMessage, len(c.fields))
	for key, raw := range c.fields {
		if key == extensionsKey || consumed[key] {
			continue
		}
		body[key] = raw
	}
	if collision, clash := extensions[cardNamespace]; clash {
		body[extensionsKey], _ = json.Marshal(map[string]json.RawMessage{cardNamespace: collision})
		delete(extensions, cardNamespace)
	}
	if len(body) > 0 {
		payload, _ := json.Marshal(body)
		remainder = append(remainder, format.Remainder{
			Owner: format.OwnerWork, Namespace: cardNamespace, Payload: payload,
		})
	}

	c.dropScripts(extensions)
	if consumed[bookKey] {
		delete(extensions, bookKey)
		remainder = append(remainder, book.preserved(parts)...)
	}
	for _, namespace := range slices.Sorted(maps.Keys(extensions)) {
		remainder = append(remainder, format.Remainder{
			Owner: format.OwnerWork, Namespace: namespace, Payload: extensions[namespace],
		})
	}
	return remainder
}

func (c card) consumed(formatID string, book lorebook) map[string]bool {
	consumed := make(map[string]bool)
	for _, key := range declaration(formatID).ConsumedKeys {
		raw, present := c.fields[key]
		if !present {
			continue
		}
		switch key {
		case bookKey:
			consumed[key] = book.found
		case "alternate_greetings", "group_only_greetings":
			var texts []string
			consumed[key] = json.Unmarshal(raw, &texts) == nil
		default:
			var text string
			consumed[key] = json.Unmarshal(raw, &text) == nil
		}
	}
	if book.found {
		consumed[bookKey] = true
	}
	return consumed
}

func (c card) parts(formatID string, book lorebook) ([]part.Part, []format.Remainder) {
	turns, rows := readDialogue(c.text(dialogueKey))
	parts := []part.Part{
		{Type: part.TypeProse, Role: part.RoleDescription, Content: part.Prose{Text: c.text("description")}},
		{Type: part.TypeProse, Role: part.RolePersonality, Content: part.Prose{Text: c.text("personality")}},
		{Type: part.TypeProse, Role: part.RoleScenario, Content: part.Prose{Text: c.text("scenario")}},
		{Type: part.TypeTextSet, Role: part.RoleGreetings, Content: part.TextSet{Texts: c.greetings("first_mes", "alternate_greetings")}},
		{Type: part.TypeDialogueSample, Role: part.RoleExampleDialogue, Content: part.DialogueSample{Turns: turns}},
	}
	optionalProse := []struct {
		field string
		role  part.Role
	}{
		{"system_prompt", part.RoleSystemPrompt},
		{"post_history_instructions", part.RolePostHistoryInstructions},
		{"creator_notes", part.RoleCreatorNotes},
	}
	for _, item := range optionalProse {
		if text := c.text(item.field); text != "" {
			parts = append(parts, part.Part{
				Type: part.TypeProse, Role: item.role, Content: part.Prose{Text: text},
			})
		}
	}
	if greetings := c.greetings("", "group_only_greetings"); formatID != V2 && len(greetings) > 0 {
		parts = append(parts, part.Part{
			Type: part.TypeTextSet, Role: part.RoleGroupGreetings,
			Content: part.TextSet{Texts: greetings},
		})
	}
	if book.found {
		parts = append(parts, part.Part{
			Type: part.TypeEntryTable, Role: part.RoleLorebookEntries, Content: book.table,
		})
	}
	if scripts, kept := c.readScripts(); len(scripts) > 0 {
		parts = append(parts, part.Part{
			Type: part.TypeScriptList, Role: part.RoleRegexScripts, Content: part.ScriptList{Scripts: scripts},
		})
		rows = append(rows, kept...)
	}
	for i := range parts {
		parts[i].ID = uuid.New()
	}
	return parts, rows
}

func (c card) greetings(primary, alternates string) []part.TextItem {
	items := make([]part.TextItem, 0)
	if primary != "" {
		items = append(items, part.TextItem{ID: part.NewItemID(), Text: c.text(primary)})
	}
	var values []string
	if raw, ok := c.fields[alternates]; ok {
		_ = json.Unmarshal(raw, &values)
	}
	for _, value := range values {
		items = append(items, part.TextItem{ID: part.NewItemID(), Text: value})
	}
	return items
}

func (c card) text(name string) string {
	raw, ok := c.fields[name]
	if !ok {
		return ""
	}
	var value string
	if err := json.Unmarshal(raw, &value); err != nil {
		return ""
	}
	return value
}

func (c card) name() string { return strings.TrimSpace(c.text("name")) }

func (c card) blurb() string {
	return truncate(firstParagraph(c.text("creator_notes")), format.MaxBlurbRunes)
}

func (c card) tags() []string {
	var values []string
	if raw, ok := c.fields["tags"]; ok {
		_ = json.Unmarshal(raw, &values)
	}
	tags := make([]string, 0, len(values))
	for _, value := range values {
		trimmed := strings.TrimSpace(value)
		if trimmed == "" || len([]rune(trimmed)) > format.MaxTagRunes {
			continue
		}
		if !slices.Contains(tags, trimmed) {
			tags = append(tags, trimmed)
		}
		if len(tags) == format.MaxTags {
			break
		}
	}
	return tags
}

func (c card) createdAt() *time.Time {
	raw, ok := c.fields["creation_date"]
	if !ok {
		return nil
	}
	var seconds int64
	if err := json.Unmarshal(raw, &seconds); err != nil || seconds <= 0 {
		return nil
	}
	made := time.Unix(seconds, 0).UTC()
	return &made
}

func (c card) extensions() map[string]json.RawMessage {
	var extensions map[string]json.RawMessage
	if raw, ok := c.fields["extensions"]; ok {
		_ = json.Unmarshal(raw, &extensions)
	}
	return extensions
}

func documentImage(file format.Inspection) []format.Media {
	for _, image := range file.Images {
		if image.Location.Container != format.ZIP {
			return []format.Media{{Role: media.Avatar, ImageID: image.ID}}
		}
	}
	return nil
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

func Modules() []format.Reader {
	return []format.Reader{CCv2Module{}, CCv3Module{}, CharXModule{}}
}

func hasNamedText(content part.Content) bool {
	set, ok := content.(part.TextSet)
	if !ok {
		return false
	}
	for _, item := range set.Texts {
		if item.Name != "" {
			return true
		}
	}
	return false
}

func hasUnnamedImage(content part.Content) bool {
	set, ok := content.(part.ImageSet)
	return ok && slices.ContainsFunc(set.Images, func(image part.ImageItem) bool {
		return strings.TrimSpace(image.Name) == ""
	})
}
