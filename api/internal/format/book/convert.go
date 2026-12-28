package book

import (
	"encoding/json"
	"maps"
	"regexp"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
)

var tavernNames = map[string]string{
	"position":                     "position",
	"exclude_recursion":            "excludeRecursion",
	"prevent_recursion":            "preventRecursion",
	"delay_until_recursion":        "delayUntilRecursion",
	"display_index":                "displayIndex",
	"probability":                  "probability",
	"useProbability":               "useProbability",
	"depth":                        "depth",
	"selectiveLogic":               "selectiveLogic",
	"outlet_name":                  "outletName",
	"group":                        "group",
	"group_override":               "groupOverride",
	"group_weight":                 "groupWeight",
	"scan_depth":                   "scanDepth",
	"case_sensitive":               "caseSensitive",
	"match_whole_words":            "matchWholeWords",
	"use_group_scoring":            "useGroupScoring",
	"automation_id":                "automationId",
	"role":                         "role",
	"vectorized":                   "vectorized",
	"sticky":                       "sticky",
	"cooldown":                     "cooldown",
	"delay":                        "delay",
	"match_persona_description":    "matchPersonaDescription",
	"match_character_description":  "matchCharacterDescription",
	"match_character_personality":  "matchCharacterPersonality",
	"match_character_depth_prompt": "matchCharacterDepthPrompt",
	"match_scenario":               "matchScenario",
	"match_creator_notes":          "matchCreatorNotes",
	"triggers":                     "triggers",
	"ignore_budget":                "ignoreBudget",
}

var lumiverseNames = map[string]string{
	"selective_logic": "selectiveLogic",
	"use_probability": "useProbability",
}

var roles = map[string]int{"system": 0, "user": 1, "assistant": 2}

func (k Kept) in(as Layout) map[string]json.RawMessage {
	fields := maps.Clone(k.Fields)
	if fields == nil {
		return make(map[string]json.RawMessage)
	}
	if k.Layout == Lumiverse && as != Lumiverse {
		fields = cardFromLumiverse(fields)
	}
	if as == SillyTavern && k.Layout != SillyTavern {
		fillExtensions(fields)
		fields = tavernFromCard(fields)
	}
	return fields
}

// Lumiverse leaves folders and tags out of cards
func cardFromLumiverse(fields map[string]json.RawMessage) map[string]json.RawMessage {
	card := make(map[string]json.RawMessage)
	extensions := keys.Object(fields[extensionsKey])
	for name, raw := range fields {
		switch name {
		case extensionsKey, "folder", "tags", "uid", "revision":
		case "position", "depth", "role", "selective", "constant", "case_sensitive", "match_whole_words",
			"comment", "name":
			card[name] = raw
		case "group_name":
			card["group"] = raw
		default:
			extensions[name] = raw
		}
	}
	for name, raw := range card {
		if keys.IsNull(raw) {
			delete(card, name)
		}
	}
	putExtensions(card, extensions)
	return card
}

// SillyTavern reads these only from extensions
func fillExtensions(fields map[string]json.RawMessage) {
	extensions := keys.Object(fields[extensionsKey])
	found := len(extensions)
	fill := func(name string, raw json.RawMessage, held bool) {
		if _, written := extensions[name]; !written && held && !keys.IsNull(raw) {
			extensions[name] = raw
		}
	}
	for _, name := range []string{"depth", "group", "match_whole_words", "case_sensitive"} {
		raw, held := fields[name]
		fill(name, raw, held)
	}
	for from, name := range lumiverseNames {
		raw, held := extensions[from]
		fill(name, raw, held)
	}
	var place int
	if raw, held := fields["position"]; held && json.Unmarshal(raw, &place) == nil {
		fill("position", raw, true)
	}
	var speaker string
	if json.Unmarshal(fields["role"], &speaker) == nil {
		number, known := roles[speaker]
		fill("role", keys.Must(number), known)
	}
	if len(extensions) != found {
		fields[extensionsKey] = keys.Must(extensions)
	}
}

func tavernFromCard(fields map[string]json.RawMessage) map[string]json.RawMessage {
	named := layouts[Card]
	tavern := make(map[string]json.RawMessage, len(fields))
	if place := named.position(fields); place != unplaced {
		tavern["position"] = keys.Must(place)
	}
	extensions := keys.Object(fields[extensionsKey])
	for name, raw := range extensions {
		written, known := tavernNames[name]
		if !known {
			continue
		}
		delete(extensions, name)
		if !keys.IsNull(raw) {
			tavern[written] = raw
		}
	}
	for name, raw := range fields {
		switch name {
		case extensionsKey, named.title, "id", "position", "role", "depth", "group", "match_whole_words", "case_sensitive":
		default:
			tavern[name] = raw
		}
	}
	putExtensions(tavern, extensions)
	return tavern
}

func Filed(payload []byte) bool {
	var entry struct {
		Folder string   `json:"folder"`
		Tags   []string `json:"tags"`
	}
	_ = json.Unmarshal(payload, &entry)
	return entry.Folder != "" || len(entry.Tags) > 0
}

func FolderLoss(count int) []format.KeptLoss {
	if count == 0 {
		return nil
	}
	return []format.KeptLoss{{ID: "lorebook_folders", Label: "Lorebook folders and tags", Count: count}}
}

var tavernPattern = regexp.MustCompile(`^/((?:[^/\\]|\\.)+)/([gi]*)$`)

// Lumiverse has one pattern switch and one case switch for all keywords
func switchPatterns(fields map[string]json.RawMessage, named layout) {
	bare := make(map[string][]string)
	var ignoresCase []bool
	for _, name := range []string{named.keys, named.secondary} {
		var words []string
		_ = json.Unmarshal(fields[name], &words)
		for _, word := range words {
			found := tavernPattern.FindStringSubmatch(word)
			if found == nil {
				return
			}
			bare[name] = append(bare[name], found[1])
			ignoresCase = append(ignoresCase, strings.Contains(found[2], "i"))
			if ignoresCase[0] != ignoresCase[len(ignoresCase)-1] {
				return
			}
		}
	}
	if len(ignoresCase) == 0 {
		return
	}
	for name, words := range bare {
		fields[name] = keys.Must(words)
	}
	fields["use_regex"] = keys.Must(true)
	fields[named.caseSensitive] = keys.Must(!ignoresCase[0])
}
