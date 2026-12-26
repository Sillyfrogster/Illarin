package preset

import (
	"encoding/json"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const Type = "preset"

func Modules() []format.Reader { return []format.Reader{LumiverseModule{}, SillyTavernModule{}} }

func declaredSlots(app App) []format.SlotDeclaration {
	named := slotsByApp[app]
	declared := make([]format.SlotDeclaration, 0,
		len(named.samplers)+len(named.completion)+len(named.advanced)+len(named.nudges))
	for _, group := range [][]slot{named.samplers, named.completion, named.advanced} {
		for _, named := range group {
			declared = append(declared, format.SlotDeclaration{
				Name: named.name, Type: slotValueTypes[named.settingType],
			})
		}
	}
	for _, name := range named.nudges {
		declared = append(declared, format.SlotDeclaration{Name: name, Type: format.ValueString})
	}
	return declared
}

var slotValueTypes = map[part.SettingType]format.ValueType{
	part.SettingNumber:  format.ValueNumber,
	part.SettingBoolean: format.ValueBoolean,
	part.SettingText:    format.ValueString,
	part.SettingStrings: format.ValueArray,
}

func settingsPart(
	role part.Role,
	values map[string]json.RawMessage,
	named []slot,
) (part.Part, bool) {
	settings := make([]part.Setting, 0, len(named))
	for _, slot := range named {
		raw, present := values[slot.name]
		if !present {
			continue
		}
		value, readable := readValue(raw, slot.settingType)
		if !readable {
			continue
		}
		delete(values, slot.name)
		settings = append(settings, part.Setting{
			ID: part.NewItemID(), Name: slot.name, Type: slot.settingType, Value: value,
		})
	}
	if len(settings) == 0 {
		return part.Part{}, false
	}
	return part.Part{
		ID: uuid.New(), Type: part.TypeSettingGroup, Role: role,
		Content: part.SettingGroup{Settings: settings},
	}, true
}

func nudgesPart(values map[string]json.RawMessage, names []string) (part.Part, bool) {
	texts := make([]part.TextItem, 0, len(names))
	for _, name := range names {
		var text string
		if !keys.Take(values, name, &text) {
			continue
		}
		texts = append(texts, part.TextItem{ID: part.NewItemID(), Name: name, Text: text})
	}
	if len(texts) == 0 {
		return part.Part{}, false
	}
	return part.Part{
		ID: uuid.New(), Type: part.TypeTextSet, Role: part.RolePromptNudges,
		Content: part.TextSet{Texts: texts},
	}, true
}

func readValue(raw json.RawMessage, holds part.SettingType) (*part.Value, bool) {
	if keys.IsNull(raw) {
		return nil, true
	}
	switch holds {
	case part.SettingNumber:
		var number float64
		if json.Unmarshal(raw, &number) != nil {
			return nil, false
		}
		return &part.Value{Number: &number}, true
	case part.SettingBoolean:
		var yes bool
		if json.Unmarshal(raw, &yes) != nil {
			return nil, false
		}
		return &part.Value{Boolean: &yes}, true
	case part.SettingText:
		var text string
		if json.Unmarshal(raw, &text) != nil {
			return nil, false
		}
		return &part.Value{Text: &text}, true
	case part.SettingStrings:
		var strings []string
		if json.Unmarshal(raw, &strings) != nil {
			return nil, false
		}
		return &part.Value{Strings: strings}, true
	}
	return nil, false
}

func writeValue(setting part.Setting) json.RawMessage {
	if setting.Value == nil {
		return json.RawMessage("null")
	}
	switch setting.Type {
	case part.SettingNumber:
		if setting.Value.Number != nil {
			return keys.Must(*setting.Value.Number)
		}
	case part.SettingBoolean:
		if setting.Value.Boolean != nil {
			return keys.Must(*setting.Value.Boolean)
		}
	case part.SettingText:
		if setting.Value.Text != nil {
			return keys.Must(*setting.Value.Text)
		}
	case part.SettingStrings:
		return keys.Must(orEmptyStrings(setting.Value.Strings))
	}
	return json.RawMessage("null")
}

func orEmptyStrings(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func settings(work format.ExportWork, role part.Role) []part.Setting {
	content, ok := work.Content(role)
	if !ok {
		return nil
	}
	group, isGroup := content.(part.SettingGroup)
	if !isGroup {
		return nil
	}
	return group.Settings
}

func fragments(work format.ExportWork) part.PromptList {
	content, ok := work.Content(part.RolePromptFragments)
	if !ok {
		return part.PromptList{}
	}
	list, isList := content.(part.PromptList)
	if !isList {
		return part.PromptList{}
	}
	return list
}

func variables(work format.ExportWork) []part.Variable {
	content, ok := work.Content(part.RolePromptVariables)
	if !ok {
		return nil
	}
	schema, isSchema := content.(part.VariableSchema)
	if !isSchema {
		return nil
	}
	return schema.Variables
}

func scripts(work format.ExportWork) []part.Script {
	content, ok := work.Content(part.RoleRegexScripts)
	if !ok {
		return nil
	}
	list, isList := content.(part.ScriptList)
	if !isList {
		return nil
	}
	return list.Scripts
}

func nudges(work format.ExportWork) []part.TextItem {
	content, ok := work.Content(part.RolePromptNudges)
	if !ok {
		return nil
	}
	set, isSet := content.(part.TextSet)
	if !isSet {
		return nil
	}
	return set.Texts
}

func unnamedSetting(named []slot) *format.ContentCondition {
	return &format.ContentCondition{
		Description: "a setting this app has no name for",
		Matches: func(content part.Content) bool {
			group, isGroup := content.(part.SettingGroup)
			if !isGroup {
				return false
			}
			for _, setting := range group.Settings {
				if setting.Value != nil && !slices.ContainsFunc(named, func(s slot) bool {
					return s.name == setting.Name
				}) {
					return true
				}
			}
			return false
		},
	}
}

func unnamedNudge(names []string) *format.ContentCondition {
	return &format.ContentCondition{
		Description: "a nudge this app does not send",
		Matches: func(content part.Content) bool {
			set, isSet := content.(part.TextSet)
			if !isSet {
				return false
			}
			for _, text := range set.Texts {
				if !slices.Contains(names, text.Name) {
					return true
				}
			}
			return false
		},
	}
}

func hasLooseVariable(content part.Content) bool {
	schema, isSchema := content.(part.VariableSchema)
	if !isSchema {
		return false
	}
	for _, variable := range schema.Variables {
		if variable.FragmentID == nil {
			return true
		}
	}
	return false
}
