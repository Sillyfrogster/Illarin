package preset

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/format/script"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

func (SillyTavernModule) Write(
	_ context.Context,
	work format.ExportWork,
) (format.MainFile, error) {
	held := preservedBy(work.Preserved)
	named := sillyTavernSlots
	list := sillyTavernFragments(fragments(work))
	identifiers := sillyTavernIdentifiers(list, held)

	body := map[string]json.RawMessage{
		stPrompts: keys.Must(writeSillyTavernPrompts(list, identifiers, held)),
		stOrder:   keys.Must(writeSillyTavernOrder(list, identifiers, held)),
	}
	for _, group := range []struct {
		role  part.Role
		slots []slot
	}{
		{part.RoleSamplerSettings, named.samplers},
		{part.RoleCompletionSettings, named.completion},
		{part.RoleAdvancedSettings, named.advanced},
	} {
		for _, setting := range settings(work, group.role) {
			if setting.Value == nil || !slices.ContainsFunc(group.slots, func(s slot) bool {
				return s.name == setting.Name
			}) {
				continue
			}
			body[setting.Name] = writeValue(setting)
		}
	}
	for _, text := range nudges(work) {
		if slices.Contains(named.nudges, text.Name) {
			body[text.Name] = keys.Must(text.Text)
		}
	}
	if written := writeSillyTavernScripts(work, held); len(written) > 0 {
		body[stExtensions] = keys.Must(map[string][]map[string]json.RawMessage{
			stScripts: written,
		})
	}

	restoreSillyTavernPreserved(body, held)
	document, err := json.Marshal(body)
	if err != nil {
		return format.MainFile{}, fmt.Errorf("write the preset: %w", err)
	}
	return format.MainFile{
		Body: document, MediaType: "application/json", Extension: ".json",
	}, nil
}

func sillyTavernFragments(list part.PromptList) part.PromptList {
	read := list.Fragments
	list.Fragments = make([]part.PromptFragment, 0, len(read))
	markers := make(map[string]int)
	for _, fragment := range read {
		if fragment.Marker != "" && fragment.Marker != "nsfw" && fragment.Marker != "enhanceDefinitions" {
			if at, duplicate := markers[fragment.Marker]; duplicate {
				list.Fragments[at].Enabled = list.Fragments[at].Enabled || fragment.Enabled
				continue
			}
			markers[fragment.Marker] = len(list.Fragments)
		}
		list.Fragments = append(list.Fragments, fragment)
	}
	return list
}

func sillyTavernIdentifiers(list part.PromptList, held kept) map[uuid.UUID]string {
	identifiers := make(map[uuid.UUID]string, len(list.Fragments))
	for _, fragment := range list.Fragments {
		identifiers[fragment.ID] = itemName(
			held, sillyTavernPromptNamespace, fragment.ID, stIdentifier,
		)
		if fragment.Marker != "" {
			identifiers[fragment.ID] = fragment.Marker
		}
	}
	return identifiers
}

func writeSillyTavernPrompts(
	list part.PromptList,
	identifiers map[uuid.UUID]string,
	held kept,
) []map[string]json.RawMessage {
	written := make([]map[string]json.RawMessage, 0, len(list.Fragments))
	for _, fragment := range list.Fragments {
		fields := map[string]json.RawMessage{
			stIdentifier: keys.Must(identifiers[fragment.ID]),
			stName:       keys.Must(fragment.Name),
		}
		marker := fragment.Marker != "" && fragment.Marker != "nsfw" && fragment.Marker != "enhanceDefinitions"
		fields[stMarker] = keys.Must(marker)
		keys.WriteIfSet(fields, stRole, fragment.Role != "", fragment.Role)
		keys.WriteIfSet(fields, stText,
			fragment.Text != "" || fragment.Marker == "", fragment.Text)
		if fragment.Placement == part.InHistory {
			fields[stPosition] = keys.Must(stInHistory)
			keys.WriteIfSet(fields, stDepth, fragment.Depth != nil, fragment.Depth)
		}
		keys.MergeAbsent(fields, held.item(sillyTavernPromptNamespace, fragment.ID))
		switch identifiers[fragment.ID] {
		case "main", "nsfw", "jailbreak", "enhanceDefinitions", "worldInfoBefore", "worldInfoAfter",
			"charDescription", "charPersonality", "scenario", "personaDescription", "dialogueExamples", "chatHistory":
			fields["system_prompt"] = keys.Must(true)
		default:
			if _, present := fields["system_prompt"]; !present {
				fields["system_prompt"] = keys.Must(false)
			}
		}
		written = append(written, fields)
	}
	return written
}

func writeSillyTavernOrder(
	list part.PromptList,
	identifiers map[uuid.UUID]string,
	held kept,
) []map[string]json.RawMessage {
	sent := make([]map[string]json.RawMessage, 0, len(list.Fragments))
	for _, fragment := range list.Fragments {
		if !fragment.Enabled && held.item(sillyTavernUnlistedNamespace, fragment.ID) != nil {
			continue
		}
		sent = append(sent, map[string]json.RawMessage{
			stIdentifier: keys.Must(identifiers[fragment.ID]),
			stEnabled:    keys.Must(fragment.Enabled),
		})
	}
	live := map[string]json.RawMessage{
		stCharacter: keys.Must(stLiveOrder),
		stOrderList: keys.Must(sent),
	}

	var others []map[string]json.RawMessage
	_ = json.Unmarshal(held.object(sillyTavernNamespace)[stOrder], &others)
	return append(others, live)
}

func writeSillyTavernScripts(work format.ExportWork, held kept) []map[string]json.RawMessage {
	return script.Write(script.SillyTavern, scripts(work), func(id uuid.UUID) script.Kept {
		return script.Kept{Layout: script.SillyTavern, Fields: held.item(sillyTavernScriptNamespace, id)}
	})
}

func restoreSillyTavernPreserved(body map[string]json.RawMessage, held kept) {
	preserved := held.object(sillyTavernNamespace)
	delete(preserved, stOrder)
	keys.MergeAbsent(body, preserved)
	sillyTavernPreservation.restoreExtensions(body, held)
}
