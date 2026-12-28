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

func (LumiverseModule) Write(
	_ context.Context,
	work format.ExportWork,
) (format.MainFile, error) {
	held := preservedBy(work.Preserved)
	named := lumiverseSlots

	body := map[string]json.RawMessage{
		lvName:   keys.Must(work.Header.Name),
		lvBlocks: keys.Must(writeLumiverseBlocks(work, held)),
	}
	keys.WriteIfSet(body, lvDescription, work.Header.Blurb != "", work.Header.Blurb)
	keys.WriteIfSet(body, lvVersion, work.Header.WorkVersion != "", work.Header.WorkVersion)
	if saved := writeSavedValues(work, held); len(saved) > 0 {
		body[lvSaved] = keys.Must(saved)
	}
	for _, group := range []struct {
		key   string
		role  part.Role
		slots []slot
	}{
		{lvSamplers, part.RoleSamplerSettings, named.samplers},
		{lvCompletion, part.RoleCompletionSettings, named.completion},
		{lvAdvanced, part.RoleAdvancedSettings, named.advanced},
	} {
		writeNested(body, group.key, writeLumiverseSettings(work, group.role, group.slots))
	}
	writeNested(body, lvBehaviour, writeLumiverseNudges(work, named.nudges))
	if written := writeLumiverseScripts(work, held); len(written) > 0 {
		body[lvScripts] = keys.Must(written)
		body[lvExtensions] = keys.Must(map[string][]map[string]json.RawMessage{
			lvScripts: written,
		})
	}

	restoreLumiversePreserved(body, held)
	document, err := json.Marshal(body)
	if err != nil {
		return format.MainFile{}, fmt.Errorf("write the preset: %w", err)
	}
	return format.MainFile{
		Body: document, MediaType: "application/json", Extension: ".json",
	}, nil
}

func writeNested(body map[string]json.RawMessage, key string, values map[string]json.RawMessage) {
	if len(values) == 0 {
		return
	}
	body[key] = keys.Must(values)
}

func writeLumiverseBlocks(
	work format.ExportWork,
	held kept,
) []map[string]json.RawMessage {
	list := fragments(work)
	names := lumiverseBlockNames(list, held)
	forms := make(map[uuid.UUID][]part.Variable)
	for _, variable := range variables(work) {
		if variable.FragmentID != nil {
			forms[*variable.FragmentID] = append(forms[*variable.FragmentID], variable)
		}
	}
	headings := make(map[uuid.UUID]part.PromptGroup, len(list.Groups))
	for _, group := range list.Groups {
		headings[group.ID] = group
	}

	written := make([]map[string]json.RawMessage, 0, len(list.Fragments)+len(list.Groups))
	placed := make(map[uuid.UUID]bool, len(list.Groups))
	next := 0
	place := func(upTo uuid.UUID) {
		for ; next < len(list.Groups); next++ {
			group := list.Groups[next]
			placed[group.ID] = true
			written = append(written, writeLumiverseHeading(group, names, held))
			if group.ID == upTo {
				next++
				return
			}
		}
	}
	for _, fragment := range list.Fragments {
		if at := fragment.GroupID; at != nil && !placed[*at] {
			if _, known := headings[*at]; known {
				place(*at)
			}
		}
		written = append(written, writeLumiverseFragment(fragment, names, forms, held))
	}
	place(uuid.Nil)
	return written
}

func lumiverseBlockNames(list part.PromptList, held kept) map[uuid.UUID]string {
	names := make(map[uuid.UUID]string, len(list.Groups)+len(list.Fragments))
	for _, group := range list.Groups {
		names[group.ID] = itemName(held, lumiverseCategoryNamespace, group.ID, lvBlockID)
	}
	for _, fragment := range list.Fragments {
		names[fragment.ID] = itemName(held, lumiverseBlockNamespace, fragment.ID, lvBlockID)
	}
	return names
}

func writeLumiverseHeading(
	group part.PromptGroup,
	names map[uuid.UUID]string,
	held kept,
) map[string]json.RawMessage {
	written := map[string]json.RawMessage{
		lvBlockID:     keys.Must(names[group.ID]),
		lvBlockName:   keys.Must(group.Name),
		lvBlockMarker: keys.Must(lvHeadingMarker),
	}
	keys.MergeAbsent(written, held.item(lumiverseCategoryNamespace, group.ID))
	return written
}

// Lumiverse puts a block with no group key in the section above it
func writeLumiverseFragment(
	fragment part.PromptFragment,
	names map[uuid.UUID]string,
	forms map[uuid.UUID][]part.Variable,
	held kept,
) map[string]json.RawMessage {
	written := map[string]json.RawMessage{
		lvBlockID:      keys.Must(names[fragment.ID]),
		lvBlockName:    keys.Must(fragment.Name),
		lvBlockText:    keys.Must(fragment.Text),
		lvBlockEnabled: keys.Must(fragment.Enabled),
	}
	keys.WriteIfSet(written, lvBlockRole, fragment.Role != "", fragment.Role)
	keys.WriteIfSet(written, lvBlockPosition, fragment.Placement != "", fragment.Placement)
	keys.WriteIfSet(written, lvBlockMarker, fragment.Marker != "", fragment.Marker)
	keys.WriteIfSet(written, lvBlockDepth, fragment.Depth != nil, fragment.Depth)
	if fragment.GroupID != nil {
		written[lvBlockGroup] = keys.Must(names[*fragment.GroupID])
	}
	if form := forms[fragment.ID]; len(form) > 0 {
		defined := make([]map[string]json.RawMessage, 0, len(form))
		for _, variable := range form {
			defined = append(defined, writeLumiverseVariable(variable, held))
		}
		written[lvBlockVars] = keys.Must(defined)
	}
	if fragment.Private {
		written[lvPrivateFlag] = keys.Must(true)
		written[lvPrivateKey] = keys.Must(fragment.PrivateKey)
	}
	keys.MergeAbsent(written, held.item(lumiverseBlockNamespace, fragment.ID))
	if _, placed := written[lvBlockGroup]; !placed {
		written[lvBlockGroup] = keys.Must(nil)
	}
	return written
}

func writeLumiverseVariable(variable part.Variable, held kept) map[string]json.RawMessage {
	fields := map[string]json.RawMessage{
		lvVarID:     keys.Must(itemName(held, LumiverseVariables, variable.ID, lvVarID)),
		lvVarName:   keys.Must(variable.Name),
		lvVarWidget: keys.Must(variable.Widget),
	}
	keys.WriteIfSet(fields, lvVarLabel, variable.Label != "", variable.Label)
	keys.WriteIfSet(fields, lvVarDescription, variable.Description != "", variable.Description)
	keys.WriteIfSet(fields, lvVarSeparator, variable.Separator != "", variable.Separator)
	keys.WriteIfSet(fields, lvVarRows, variable.Rows > 0, variable.Rows)
	if variable.Default != nil {
		fields[lvVarDefault] = writeFreeValue(*variable.Default)
	}
	if len(variable.Options) > 0 {
		choices := make([]map[string]json.RawMessage, 0, len(variable.Options))
		for _, option := range variable.Options {
			choices = append(choices, map[string]json.RawMessage{
				lvOptionKey:   keys.Must(option.Named()),
				lvOptionLabel: keys.Must(option.Label),
				lvOptionValue: keys.Must(option.Value),
			})
		}
		fields[lvVarOptions] = keys.Must(choices)
	}
	if bounds := variable.Range; bounds != nil {
		keys.WriteIfSet(fields, lvVarMin, bounds.Min != nil, bounds.Min)
		keys.WriteIfSet(fields, lvVarMax, bounds.Max != nil, bounds.Max)
		keys.WriteIfSet(fields, lvVarStep, bounds.Step != nil, bounds.Step)
	}
	preserved := held.item(LumiverseVariables, variable.ID)
	var unread string
	if variable.Widget == part.WidgetText && variable.Default == nil &&
		json.Unmarshal(preserved[lvVarWidget], &unread) == nil && unread != "" {
		fields[lvVarWidget] = preserved[lvVarWidget]
	}
	keys.MergeAbsent(fields, preserved)
	if unread == "" {
		keys.MergeAbsent(fields, neededFields(variable))
	}
	return fields
}

// Lumiverse refuses a whole preset when one option lacks these
func neededFields(variable part.Variable) map[string]json.RawMessage {
	start := usualStart(variable)
	fields := map[string]json.RawMessage{
		lvVarLabel: keys.Must(variable.Name), lvVarDefault: writeFreeValue(start),
	}
	switch variable.Widget {
	case part.WidgetSelect, part.WidgetMultiSelect:
		fields[lvVarOptions] = keys.Must([]string{})
	case part.WidgetSlider:
		if variable.Default != nil && variable.Default.Number != nil {
			start = *variable.Default
		}
		fields[lvVarMin], fields[lvVarMax] = keys.Must(min(0, *start.Number)), keys.Must(max(100, *start.Number))
	case part.WidgetRange:
		if variable.Default != nil && len(variable.Default.Numbers) == 2 {
			start = *variable.Default
		}
		fields[lvVarMin], fields[lvVarMax] = keys.Must(start.Numbers[0]), keys.Must(start.Numbers[1])
	}
	return fields
}

func usualStart(variable part.Variable) part.Value {
	bounds := part.VariableRange{}
	if variable.Range != nil {
		bounds = *variable.Range
	}
	var low float64
	if bounds.Min != nil {
		low = *bounds.Min
	}
	switch variable.Widget {
	case part.WidgetSwitch:
		return part.Value{Number: new(float64)}
	case part.WidgetNumber, part.WidgetSlider:
		return part.Value{Number: &low}
	case part.WidgetRange:
		high := low
		if bounds.Max != nil {
			high = *bounds.Max
		}
		return part.Value{Numbers: []float64{low, high}}
	case part.WidgetSelect:
		first := ""
		if len(variable.Options) > 0 {
			first = variable.Options[0].Named()
		}
		return part.Value{Text: &first}
	case part.WidgetMultiSelect:
		return part.Value{Strings: []string{}}
	}
	return part.Value{Text: new(string)}
}

func writeSavedValues(
	work format.ExportWork,
	held kept,
) map[string]map[string]json.RawMessage {
	names := lumiverseBlockNames(fragments(work), held)
	saved := make(map[string]map[string]json.RawMessage)
	for _, variable := range variables(work) {
		if variable.FragmentID == nil || variable.Value == nil {
			continue
		}
		name, known := names[*variable.FragmentID]
		if !known {
			continue
		}
		if saved[name] == nil {
			saved[name] = make(map[string]json.RawMessage)
		}
		saved[name][variable.Name] = writeFreeValue(*variable.Value)
	}
	return saved
}

func writeLumiverseSettings(
	work format.ExportWork,
	role part.Role,
	named []slot,
) map[string]json.RawMessage {
	written := make(map[string]json.RawMessage)
	for _, setting := range settings(work, role) {
		if !slices.ContainsFunc(named, func(s slot) bool { return s.name == setting.Name }) {
			continue
		}
		written[setting.Name] = writeValue(setting)
	}
	return written
}

func writeLumiverseNudges(work format.ExportWork, names []string) map[string]json.RawMessage {
	written := make(map[string]json.RawMessage)
	for _, text := range nudges(work) {
		if slices.Contains(names, text.Name) {
			written[text.Name] = keys.Must(text.Text)
		}
	}
	return written
}

func writeLumiverseScripts(work format.ExportWork, held kept) []map[string]json.RawMessage {
	return script.Write(script.Lumiverse, scripts(work), func(id uuid.UUID) script.Kept {
		return script.Kept{Layout: script.Lumiverse, Fields: held.item(lumiverseScriptNamespace, id)}
	})
}

func writeFreeValue(value part.Value) json.RawMessage {
	switch {
	case value.Number != nil:
		return keys.Must(*value.Number)
	case value.Boolean != nil:
		return keys.Must(*value.Boolean)
	case value.Text != nil:
		return keys.Must(*value.Text)
	case value.Numbers != nil:
		return keys.Must(value.Numbers)
	default:
		return keys.Must(orEmptyStrings(value.Strings))
	}
}

func restoreLumiversePreserved(body map[string]json.RawMessage, held kept) {
	preserved := held.object(lumiverseNamespace)
	for _, key := range []string{lvSamplers, lvCompletion, lvAdvanced, lvBehaviour} {
		inside := keys.Object(preserved[key])
		if len(inside) == 0 {
			continue
		}
		written := keys.Object(body[key])
		keys.MergeAbsent(written, inside)
		body[key] = keys.Must(written)
		delete(preserved, key)
	}
	keys.MergeAbsent(body, preserved)
	lumiversePreservation.restoreExtensions(body, held)
}
