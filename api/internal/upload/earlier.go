package upload

import (
	"context"
	"encoding/json"
	"io"
	"maps"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/format/lorebook"
	"github.com/Sillyfrogster/Illarin/api/internal/format/pack"
	"github.com/Sillyfrogster/Illarin/api/internal/format/preset"
	"github.com/Sillyfrogster/Illarin/api/internal/format/theme"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

// a part without content is one the first reader skipped
type reading struct {
	format string
	parts  []part.Part
	kept   []format.Remainder
}

const (
	cardBook       = "character_book"
	cardScripts    = "regex_scripts"
	cardModules    = "lumiverse_modules"
	modulesFile    = "lumiverse_modules.json"
	modulesBook    = "lumiverse_world_book"
	unlistedPrompt = "preset_sillytavern_unlisted"
	createdKey     = "createdAt"
)

// parts that shared kept data are repaired together
func earlierReadings(
	ctx context.Context, file format.Inspection, match format.Match, now preparedImport,
) ([]reading, error) {
	payload, _ := match.Payload(file)
	switch now.Parsed.Format {
	case character.V2, character.V3, character.CharX:
		fields, _ := character.Fields(file, match)
		return earlierCharacter(ctx, file, fields, now)
	case lorebook.ID, lorebook.SillyTavernID, lorebook.LumiverseID:
		return []reading{earlierLorebook(payload.Root["entries"], now)}, nil
	case preset.SillyTavernID, preset.LumiverseID:
		return earlierPreset(now), nil
	case pack.ID:
		return []reading{earlierPack(now)}, nil
	case theme.LumiverseID:
		return []reading{earlierTheme(payload.Root[createdKey], now)}, nil
	}
	return nil, nil
}

func earlierCharacter(
	ctx context.Context, file format.Inspection, fields map[string]json.RawMessage, now preparedImport,
) ([]reading, error) {
	var sample string
	_ = json.Unmarshal(fields["mes_example"], &sample)
	dialogue := reading{format: now.Parsed.Format, parts: []part.Part{{
		ID: uuid.New(), Type: part.TypeDialogueSample, Role: part.RoleExampleDialogue,
		Content: part.DialogueSample{Turns: earlierTurns(sample)},
	}}}

	extensions := keys.Object(fields["extensions"])
	entries := earlierCardBook(fields, extensions)
	entries.format = now.Parsed.Format
	scripts := reading{format: now.Parsed.Format, parts: []part.Part{{Role: part.RoleRegexScripts}}}
	for _, namespace := range []string{cardScripts, cardModules} {
		if raw, held := extensions[namespace]; held {
			scripts.kept = append(scripts.kept, workRow(namespace, raw))
		}
	}
	bundled, err := archivedModules(ctx, file)
	if err != nil {
		return nil, err
	}
	if bundled != nil {
		scripts.kept = append(scripts.kept, *bundled)
	}
	if !holdsRow(now.Parsed.Remainder, modulesBook) {
		return []reading{dialogue, entries, scripts}, nil
	}
	entries.parts, entries.kept = append(entries.parts, scripts.parts...), append(entries.kept, scripts.kept...)
	return []reading{dialogue, entries}, nil
}

func workRow(namespace string, payload json.RawMessage) format.Remainder {
	return format.Remainder{Owner: format.OwnerWork, Namespace: namespace, Payload: payload}
}

func holdsRow(rows []format.Remainder, namespace string) bool {
	return slices.ContainsFunc(rows, func(row format.Remainder) bool { return row.Namespace == namespace })
}

func archivedModules(ctx context.Context, file format.Inspection) (*format.Remainder, error) {
	if !slices.ContainsFunc(file.ZIPEntries, func(entry format.ZIPEntry) bool { return entry.Name == modulesFile }) {
		return nil, nil
	}
	opened, err := file.OpenZIPEntry(ctx, modulesFile)
	if err != nil {
		return nil, err
	}
	defer opened.Close()
	data, err := io.ReadAll(opened)
	if err != nil {
		return nil, err
	}
	row := workRow(character.MemberNamespace+modulesFile, keys.Must(map[string][]byte{"bytes": data}))
	return &row, nil
}

func earlierTurns(sample string) []part.DialogueTurn {
	var turns []part.DialogueTurn
	for line := range strings.Lines(sample) {
		line = strings.TrimSpace(line)
		if line == "" || line == "<START>" {
			continue
		}
		speaker, text, found := strings.Cut(line, ":")
		if !found {
			speaker, text = "", line
		}
		turns = append(turns, part.DialogueTurn{
			ID: part.NewItemID(), Speaker: strings.TrimSpace(speaker), Text: strings.TrimSpace(text),
		})
	}
	return turns
}

func earlierCardBook(fields, extensions map[string]json.RawMessage) reading {
	raw := fields[cardBook]
	if len(raw) == 0 {
		raw = extensions[cardBook]
	}
	source := keys.Object(raw)
	var listed []json.RawMessage
	if held, present := source["entries"]; !present || json.Unmarshal(held, &listed) != nil {
		return reading{parts: []part.Part{{Role: part.RoleLorebookEntries}}}
	}
	delete(source, "entries")
	held, kept := earlierEntries(cardEntry, listed, cardBook)
	if len(source) > 0 {
		kept = append(kept, format.Remainder{
			Owner: format.OwnerElement, OwnerID: held.ID, Namespace: cardBook, Payload: keys.Must(source),
		})
	}
	return reading{parts: []part.Part{held}, kept: kept}
}

// Lumiverse lorebooks were once read as plain ones
func earlierLorebook(raw json.RawMessage, now preparedImport) reading {
	if now.Parsed.Format == lorebook.SillyTavernID {
		listed, _ := lorebook.Keyed(raw)
		held, kept := earlierEntries(tavernEntry, listed, "lorebook_sillytavern_entry")
		return reading{format: lorebook.SillyTavernID, parts: []part.Part{held}, kept: kept}
	}
	var listed []json.RawMessage
	_ = json.Unmarshal(raw, &listed)
	held, kept := earlierEntries(cardEntry, listed, "lorebook_entry")
	return reading{format: lorebook.ID, parts: []part.Part{held}, kept: kept}
}

func earlierEntries(
	read func(map[string]json.RawMessage, *part.Entry), listed []json.RawMessage, namespace string,
) (part.Part, []format.Remainder) {
	entries := make([]part.Entry, 0, len(listed))
	var rows []format.Remainder
	for _, payload := range listed {
		entry := part.Entry{ID: part.NewItemID(), Enabled: true}
		left := payload
		var fields map[string]json.RawMessage
		if json.Unmarshal(payload, &fields) == nil && fields != nil {
			read(fields, &entry)
			left = keys.Must(fields)
		}
		entries = append(entries, entry)
		if string(left) != "{}" {
			rows = append(rows, format.Remainder{
				Owner: format.OwnerItem, OwnerID: entry.ID, Namespace: namespace, Payload: left,
			})
		}
	}
	return part.Part{
		ID: uuid.New(), Type: part.TypeEntryTable, Role: part.RoleLorebookEntries,
		Content: part.EntryTable{Entries: entries},
	}, rows
}

func cardEntry(fields map[string]json.RawMessage, entry *part.Entry) {
	keys.Take(fields, "name", &entry.Name)
	keys.Take(fields, "keys", &entry.Keys)
	keys.Take(fields, "secondary_keys", &entry.SecondaryKeys)
	keys.Take(fields, "selective", &entry.Selective)
	keys.Take(fields, "case_sensitive", &entry.CaseSensitive)
	keys.Take(fields, "constant", &entry.Constant)
	keys.Take(fields, "enabled", &entry.Enabled)
	keys.Take(fields, "insertion_order", &entry.Order)
	keys.Take(fields, "content", &entry.Text)
	var position string
	if !keys.Take(fields, "position", &position) {
		return
	}
	switch position {
	case "":
	case "before_char", "before_character":
		entry.Position = part.BeforeCharacter
	case "after_char", "after_character":
		entry.Position = part.AfterCharacter
	default:
		fields["position"] = keys.Must(position)
	}
}

func tavernEntry(fields map[string]json.RawMessage, entry *part.Entry) {
	keys.Take(fields, "comment", &entry.Name)
	keys.Take(fields, "key", &entry.Keys)
	keys.Take(fields, "keysecondary", &entry.SecondaryKeys)
	keys.Take(fields, "selective", &entry.Selective)
	keys.Take(fields, "caseSensitive", &entry.CaseSensitive)
	keys.Take(fields, "constant", &entry.Constant)
	keys.Take(fields, "order", &entry.Order)
	keys.Take(fields, "content", &entry.Text)
	keys.Take(fields, "excludeRecursion", &entry.Recursion.Exclude)
	keys.Take(fields, "preventRecursion", &entry.Recursion.Prevent)
	keys.Take(fields, "delayUntilRecursion", &entry.Recursion.DelayUntil)
	var disabled bool
	if keys.Take(fields, "disable", &disabled) {
		entry.Enabled = !disabled
	}
	var position int
	if !keys.Take(fields, "position", &position) {
		return
	}
	switch position {
	case 0:
		entry.Position = part.BeforeCharacter
	case 1:
		entry.Position = part.AfterCharacter
	default:
		fields["position"] = keys.Must(position)
	}
}

func earlierPreset(now preparedImport) []reading {
	var readings []reading
	for _, one := range now.Parts {
		was := reading{format: now.Parsed.Format, parts: []part.Part{one}}
		kept := was.matching(now.Parts, now.Parsed.Remainder).kept
		switch content := one.Content.(type) {
		case part.PromptList:
			was.kept = slices.DeleteFunc(kept, func(row format.Remainder) bool { return row.Namespace == unlistedPrompt })
		case part.ScriptList:
			was.parts[0].Content, was.kept = earlierScripts(was.format, content.Scripts, kept)
		default:
			continue
		}
		readings = append(readings, was)
	}
	return readings
}

var placements = map[string]map[part.ScriptTarget]any{
	preset.SillyTavernID: {
		part.TargetUserInput: 1, part.TargetModelOutput: 2, part.TargetSlashCommand: 3,
		part.TargetLorebook: 5, part.TargetReasoning: 6,
	},
	preset.LumiverseID: {
		part.TargetUserInput: "user_input", part.TargetModelOutput: "ai_output",
		part.TargetLorebook: "world_info", part.TargetReasoning: "reasoning",
	},
}

func earlierScripts(
	from string, scripts []part.Script, rows []format.Remainder,
) (part.ScriptList, []format.Remainder) {
	left := make(map[uuid.UUID]format.Remainder)
	for _, row := range rows {
		left[row.OwnerID] = row
	}
	was := slices.Clone(scripts)
	for at := range was {
		one := &was[at]
		tavern := from == preset.SillyTavernID
		if tavern && one.Flags != "" {
			one.Find, one.Flags = "/"+one.Find+"/"+one.Flags, ""
		}
		if tavern && slices.Equal(one.Affects, []part.ScriptEffect{part.EffectMessage}) {
			one.Affects = []part.ScriptEffect{part.EffectDisplay, part.EffectPrompt}
		}
		if !slices.Contains(one.Targets, part.TargetReasoning) {
			continue
		}
		named := make([]any, 0, len(one.Targets))
		for _, target := range one.Targets {
			named = append(named, placements[from][target])
		}
		one.Targets = nil
		fields := keys.Object(left[one.ID].Payload)
		fields["placement"] = keys.Must(named)
		left[one.ID] = format.Remainder{
			Owner: format.OwnerItem, OwnerID: one.ID, Namespace: from + "_script", Payload: keys.Must(fields),
		}
	}
	return part.ScriptList{Scripts: was}, slices.Collect(maps.Values(left))
}

func earlierPack(now preparedImport) reading {
	was := reading{format: pack.ID}
	at := slices.IndexFunc(now.Parts, func(one part.Part) bool { return one.Role == part.RolePackItems })
	held := now.Parts[at]
	list, _ := held.Content.(part.RecordList)
	body := make(map[string]json.RawMessage)
	for _, row := range now.Parsed.Remainder {
		if row.Namespace == pack.ID {
			body = keys.Object(row.Payload)
			continue
		}
		was.kept = append(was.kept, row)
	}
	keys.WriteIfSet(body, "loomTools", len(list.LoomTools) > 0, list.LoomTools)
	keys.WriteIfSet(body, "regexScripts", len(list.Scripts) > 0, list.Scripts)
	if len(body) > 0 {
		was.kept = append(was.kept, workRow(pack.ID, keys.Must(body)))
	}
	list.LoomTools, list.Scripts, list.Records = nil, nil, slices.Clone(list.Records)
	held.Content = list
	was.parts = []part.Part{held}
	return was
}

func earlierTheme(created json.RawMessage, now preparedImport) reading {
	was := reading{format: theme.LumiverseID}
	for _, row := range now.Parsed.Remainder {
		if row.Namespace != theme.LumiverseID {
			continue
		}
		fields := keys.Object(row.Payload)
		var written string
		if json.Unmarshal(created, &written) == nil {
			delete(fields, createdKey)
		}
		was.kept = append(was.kept, workRow(row.Namespace, keys.Must(fields)))
	}
	return was
}
