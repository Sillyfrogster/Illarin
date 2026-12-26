package script

import (
	"encoding/json"
	"fmt"
	"maps"
	"regexp"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

type Layout int

const (
	SillyTavern Layout = iota
	Lumiverse
)

type layout struct {
	name, description, find, flags, replace, trim string
	disabled, runOnEdit, minDepth, maxDepth       string
}

var layouts = map[Layout]layout{
	SillyTavern: {
		name: "scriptName", find: "findRegex", replace: "replaceString", trim: "trimStrings",
		disabled: "disabled", runOnEdit: "runOnEdit", minDepth: "minDepth", maxDepth: "maxDepth",
	},
	Lumiverse: {
		name: "name", description: "description", find: "find_regex", flags: "flags",
		replace: "replace_string", trim: "trim_strings", disabled: "disabled",
		runOnEdit: "run_on_edit", minDepth: "min_depth", maxDepth: "max_depth",
	},
}

const (
	placementKey  = "placement"
	displayOnly   = "markdownOnly"
	promptOnly    = "promptOnly"
	tavernMacros  = "substituteRegex"
	tavernID      = "id"
	effectsKey    = "target"
	lumiMacros    = "substitute_macros"
	lumiSortOrder = "sort_order"
)

var (
	tavernTargets = map[int]part.ScriptTarget{
		1: part.TargetUserInput,
		2: part.TargetModelOutput,
		3: part.TargetSlashCommand,
		5: part.TargetLorebook,
		6: part.TargetReasoning,
	}
	lumiTargets = map[string]part.ScriptTarget{
		"user_input": part.TargetUserInput,
		"ai_output":  part.TargetModelOutput,
		"world_info": part.TargetLorebook,
		"reasoning":  part.TargetReasoning,
	}
	lumiEffects = map[string]part.ScriptEffect{
		"display":  part.EffectDisplay,
		"prompt":   part.EffectPrompt,
		"response": part.EffectMessage,
	}
	macros = []string{"none", "raw", "escaped"}
)

// Kept is what a file said about a script beyond the fields Illarin edits
type Kept struct {
	Layout Layout
	Fields map[string]json.RawMessage
}

func Read(as Layout, listed []json.RawMessage) ([]part.Script, map[uuid.UUID]map[string]json.RawMessage) {
	named := layouts[as]
	scripts := make([]part.Script, 0, len(listed))
	kept := make(map[uuid.UUID]map[string]json.RawMessage, len(listed))
	for _, raw := range listed {
		fields := keys.Object(raw)
		if len(fields) == 0 {
			continue
		}
		read := part.Script{ID: part.NewItemID(), Enabled: true}
		keys.Take(fields, named.name, &read.Name)
		keys.Take(fields, named.description, &read.Description)
		keys.Take(fields, named.find, &read.Find)
		keys.Take(fields, named.flags, &read.Flags)
		if parts := literal.FindStringSubmatch(read.Find); as == SillyTavern && parts != nil && parts[2] != "" {
			read.Find, read.Flags = parts[1], parts[2]
		}
		keys.Take(fields, named.replace, &read.Replace)
		keys.Take(fields, named.trim, &read.Trim)
		keys.Take(fields, named.runOnEdit, &read.RunOnEdit)
		read.MinDepth = takeDepth(fields, named.minDepth)
		read.MaxDepth = takeDepth(fields, named.maxDepth)
		var disabled bool
		if keys.Take(fields, named.disabled, &disabled) {
			read.Enabled = !disabled
		}
		if as == SillyTavern {
			read.Targets = takeNamed(fields, placementKey, tavernTargets)
			read.Affects = takeTavernEffects(fields)
		} else {
			read.Targets = takeNamed(fields, placementKey, lumiTargets)
			read.Affects = takeNamed(fields, effectsKey, lumiEffects)
		}
		scripts = append(scripts, read)
		if len(fields) > 0 {
			kept[read.ID] = fields
		}
	}
	return scripts, kept
}

func takeDepth(fields map[string]json.RawMessage, name string) *int {
	var depth int
	if !keys.Take(fields, name, &depth) {
		return nil
	}
	return &depth
}

// takeNamed leaves the whole list in fields when it holds a name Illarin doesn't know
func takeNamed[N comparable, T any](fields map[string]json.RawMessage, name string, known map[N]T) []T {
	var listed []N
	if raw, held := fields[name]; !held || json.Unmarshal(raw, &listed) != nil {
		return nil
	}
	found := make([]T, 0, len(listed))
	for _, one := range listed {
		value, worded := known[one]
		if !worded {
			return nil
		}
		found = append(found, value)
	}
	delete(fields, name)
	return found
}

// takeTavernEffects reads two switches that change the saved message when both are off
func takeTavernEffects(fields map[string]json.RawMessage) []part.ScriptEffect {
	var display, prompt bool
	shown := keys.Take(fields, displayOnly, &display)
	sent := keys.Take(fields, promptOnly, &prompt)
	if !shown && !sent {
		return nil
	}
	effects := make([]part.ScriptEffect, 0, 2)
	if display {
		effects = append(effects, part.EffectDisplay)
	}
	if prompt {
		effects = append(effects, part.EffectPrompt)
	}
	if len(effects) == 0 {
		effects = append(effects, part.EffectMessage)
	}
	return effects
}

func Write(as Layout, list []part.Script, kept func(uuid.UUID) Kept) []map[string]json.RawMessage {
	named := layouts[as]
	written := make([]map[string]json.RawMessage, 0, len(list))
	for index, script := range list {
		fields := map[string]json.RawMessage{
			named.disabled:  keys.Must(!script.Enabled),
			named.replace:   keys.Must(script.Replace),
			named.runOnEdit: keys.Must(script.RunOnEdit),
		}
		keys.WriteIfSet(fields, named.name, script.Name != "", script.Name)
		keys.WriteIfSet(fields, named.minDepth, script.MinDepth != nil, script.MinDepth)
		keys.WriteIfSet(fields, named.maxDepth, script.MaxDepth != nil, script.MaxDepth)
		if as == SillyTavern {
			writeTavern(fields, script)
		} else {
			writeLumiverse(fields, script, index)
		}
		keys.MergeAbsent(fields, kept(script.ID).in(as))
		written = append(written, fields)
	}
	if as == SillyTavern {
		for index, fields := range written {
			if _, held := fields[tavernID]; !held {
				fields[tavernID] = keys.Must(list[index].ID)
			}
		}
	}
	if as == Lumiverse {
		keepSorted(written)
	}
	return written
}

func writeTavern(fields map[string]json.RawMessage, script part.Script) {
	find := script.Find
	if script.Flags != "" {
		find = "/" + script.Find + "/" + script.Flags
	}
	fields[layouts[SillyTavern].find] = keys.Must(find)
	fields[layouts[SillyTavern].trim] = keys.Must(append([]string{}, script.Trim...))
	if numbers := namesFor(script.Targets, tavernTargets); len(numbers) > 0 {
		slices.Sort(numbers)
		fields[placementKey] = keys.Must(numbers)
	}
	if len(script.Affects) == 0 {
		return
	}
	whole := slices.Contains(script.Affects, part.EffectMessage)
	fields[displayOnly] = keys.Must(!whole && slices.Contains(script.Affects, part.EffectDisplay))
	fields[promptOnly] = keys.Must(!whole && slices.Contains(script.Affects, part.EffectPrompt))
}

var literal = regexp.MustCompile(`(?s)^/(.+)/([dgimsuvy]*)$`)

// writeLumiverse names every script, because Lumiverse skips one with no name
func writeLumiverse(fields map[string]json.RawMessage, script part.Script, index int) {
	named := layouts[Lumiverse]
	find, flags := script.Find, script.Flags
	if parts := literal.FindStringSubmatch(find); parts != nil && flags == "" {
		find, flags = parts[1], parts[2]
	}
	fields[named.find], fields[named.flags] = keys.Must(find), keys.Must(flags)
	if script.Name == "" {
		fields[named.name] = keys.Must(fmt.Sprintf("Script %d", index+1))
	}
	keys.WriteIfSet(fields, named.description, script.Description != "", script.Description)
	keys.WriteIfSet(fields, named.trim, script.Trim != nil, script.Trim)
	for name, depth := range map[string]*int{named.minDepth: script.MinDepth, named.maxDepth: script.MaxDepth} {
		if depth != nil && *depth < 0 {
			delete(fields, name)
		}
	}
	targets, effects := namesFor(script.Targets, lumiTargets), namesFor(script.Affects, lumiEffects)
	keys.WriteIfSet(fields, placementKey, len(targets) > 0, targets)
	keys.WriteIfSet(fields, effectsKey, len(effects) > 0, effects)
}

func namesFor[N comparable, T comparable](values []T, known map[N]T) []N {
	names := make([]N, 0, len(values))
	for _, value := range values {
		for name, worded := range known {
			if worded == value {
				names = append(names, name)
				break
			}
		}
	}
	return names
}

// in converts only how a script treats macros, the one kept field both apps have
func (k Kept) in(as Layout) map[string]json.RawMessage {
	if k.Layout == as {
		return maps.Clone(k.Fields)
	}
	converted := make(map[string]json.RawMessage)
	if as == Lumiverse {
		var number int
		if json.Unmarshal(k.Fields[tavernMacros], &number) == nil && number >= 0 && number < len(macros) {
			converted[lumiMacros] = keys.Must(macros[number])
		}
		return converted
	}
	var word string
	_ = json.Unmarshal(k.Fields[lumiMacros], &word)
	if number := slices.Index(macros, word); number >= 0 {
		converted[tavernMacros] = keys.Must(number)
	}
	return converted
}

func keepSorted(written []map[string]json.RawMessage) {
	last, listed, ordered := 0, 0, true
	for _, fields := range written {
		var order int
		if raw, held := fields[lumiSortOrder]; held && json.Unmarshal(raw, &order) == nil {
			ordered = ordered && (listed == 0 || order >= last)
			last = order
			listed++
		}
	}
	if ordered && listed == len(written) {
		return
	}
	for index, fields := range written {
		fields[lumiSortOrder] = keys.Must(index)
	}
}

// Same says whether two readings of a file's scripts would run alike in SillyTavern
func Same(one, other []part.Script) bool {
	return slices.Equal(inTavern(one), inTavern(other))
}

func inTavern(list []part.Script) []string {
	written := make([]string, 0, len(list))
	for _, fields := range Write(SillyTavern, list, func(uuid.UUID) Kept { return Kept{} }) {
		delete(fields, tavernID)
		written = append(written, string(keys.Must(fields)))
	}
	return written
}
