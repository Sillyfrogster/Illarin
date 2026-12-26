package preset

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const SillyTavernID = "preset_sillytavern"

const (
	sillyTavernNamespace       = SillyTavernID
	sillyTavernPromptNamespace = SillyTavernID + "_prompt"
	sillyTavernScriptNamespace = SillyTavernID + "_script"
)

var sillyTavernPreservation = preservation{
	body: sillyTavernNamespace, extensions: stExtensions,
	reserved: []string{
		sillyTavernNamespace, sillyTavernPromptNamespace, sillyTavernScriptNamespace,
	},
}

const (
	stPrompts    = "prompts"
	stOrder      = "prompt_order"
	stExtensions = "extensions"
	stScripts    = "regex_scripts"
)

const (
	stIdentifier = "identifier"
	stName       = "name"
	stRole       = "role"
	stText       = "content"
	stMarker     = "marker"
	stPosition   = "injection_position"
	stDepth      = "injection_depth"
	stCharacter  = "character_id"
	stOrderList  = "order"
	stEnabled    = "enabled"
)

const (
	stScriptName     = "scriptName"
	stScriptFind     = "findRegex"
	stScriptReplace  = "replaceString"
	stScriptTrim     = "trimStrings"
	stScriptOver     = "placement"
	stScriptDisabled = "disabled"
	stScriptDisplay  = "markdownOnly"
	stScriptPrompt   = "promptOnly"
	stScriptOnEdit   = "runOnEdit"
	stScriptMinDepth = "minDepth"
	stScriptMaxDepth = "maxDepth"
)

const stLiveOrder = 100001

const (
	stInOrder   = 0
	stInHistory = 1
)

var sillyTavernScriptTargets = map[float64]part.ScriptTarget{
	1: part.TargetUserInput,
	2: part.TargetModelOutput,
	3: part.TargetSlashCommand,
	5: part.TargetLorebook,
}

type SillyTavernModule struct{}

func (SillyTavernModule) ID() string { return SillyTavernID }

func (SillyTavernModule) Declaration() format.Declaration {
	named := slotsByApp[SillyTavern]
	return format.Declaration{
		ID: SillyTavernID, Label: "SillyTavern preset", Type: Type,
		Direction: format.Direction{Read: true, Write: true},
		Recognition: []format.Recognition{{
			Type:       format.RecognitionShape,
			Containers: []format.Container{format.JSON},
			Required: map[string]format.ValueType{
				stPrompts: format.ValueArray, stOrder: format.ValueArray,
			},
		}},
		Roles: map[part.Role]format.DirectionalRoleSupport{
			part.RolePromptFragments: {
				Read: format.RoleSupport{Grade: format.SupportFull},
				Write: format.RoleSupport{
					Grade: format.SupportPartial,
					Condition: &format.ContentCondition{
						Description: "the headings over the fragments, and a fragment " +
							"placed before or after the history, because the file has neither",
						Matches: hasHeadingOrHistoryPlacement,
					},
				},
			},
			part.RolePromptVariables: {
				Read:  format.RoleSupport{Grade: format.SupportNone},
				Write: format.RoleSupport{Grade: format.SupportNone},
			},
			part.RoleSamplerSettings:    sillyTavernSettingSupport(named.samplers),
			part.RoleCompletionSettings: sillyTavernSettingSupport(named.completion),
			part.RoleAdvancedSettings:   sillyTavernSettingSupport(named.advanced),
			part.RolePromptNudges: {
				Read: format.RoleSupport{Grade: format.SupportFull},
				Write: format.RoleSupport{
					Grade:     format.SupportPartial,
					Condition: unnamedNudge(named.nudges),
				},
			},
			part.RoleRegexScripts: {
				Read:  format.RoleSupport{Grade: format.SupportFull},
				Write: format.RoleSupport{Grade: format.SupportFull},
			},
			part.RoleGallery: {
				Read:  format.RoleSupport{Grade: format.SupportNone},
				Write: format.RoleSupport{Grade: format.SupportNone},
			},
			part.RoleCreatorNotes: {
				Read:  format.RoleSupport{Grade: format.SupportNone},
				Write: format.RoleSupport{Grade: format.SupportNone},
			},
		},
		Header: nil,
		Slots:  declaredSlots(SillyTavern),
		Limits: format.ContentLimits{
			PayloadBytes: part.MaxPayloadBytes, CollectionItems: part.MaxCollectionItems,
			ItemBytes: part.MaxItemBytes,
		},
		ConsumedKeys: sillyTavernConsumedKeys(named),
		Boilerplate:  nil,
		Preservation: format.PreservationDeclaration{
			Body: sillyTavernNamespace, Container: []string{stExtensions},
		},
		TestedOriginalFormats: []string{SillyTavernID, format.OriginalFormatIllarin},
	}
}

func sillyTavernConsumedKeys(named namedSlots) []string {
	consumed := []string{stPrompts, stOrder}
	for _, group := range [][]slot{named.samplers, named.completion, named.advanced} {
		for _, slot := range group {
			consumed = append(consumed, slot.name)
		}
	}
	return append(consumed, named.nudges...)
}

func sillyTavernSettingSupport(named []slot) format.DirectionalRoleSupport {
	return format.DirectionalRoleSupport{
		Read:  format.RoleSupport{Grade: format.SupportFull},
		Write: format.RoleSupport{Grade: format.SupportPartial, Condition: unnamedSetting(named)},
	}
}

func hasHeadingOrHistoryPlacement(content part.Content) bool {
	list, isList := content.(part.PromptList)
	if !isList {
		return false
	}
	for _, fragment := range list.Fragments {
		if fragment.GroupID != nil ||
			fragment.Placement == part.BeforeHistory ||
			fragment.Placement == part.AfterHistory {
			return true
		}
	}
	return false
}

func (m SillyTavernModule) Match(file format.Inspection) (format.Match, bool) {
	return format.MatchByDeclaration(file, m.Declaration())
}

func (m SillyTavernModule) Parse(
	_ context.Context,
	file format.Inspection,
	match format.Match,
) (format.Parsed, error) {
	payload, ok := match.Payload(file)
	if !ok {
		return format.Parsed{}, fmt.Errorf("%s payload: the matched payload is missing", SillyTavernID)
	}
	source := maps.Clone(payload.Root)

	var prompts []json.RawMessage
	if raw, present := source[stPrompts]; !present || json.Unmarshal(raw, &prompts) != nil {
		return format.Parsed{}, format.MalformedInput(fmt.Errorf(
			"%s prompts: a preset's prompt fragments have to be a list", SillyTavernID,
		))
	}
	delete(source, stPrompts)

	live, ordered := takeLiveOrder(source)
	list, leftovers := readSillyTavernPrompts(prompts, live, ordered)
	parts := []part.Part{{
		ID: uuid.New(), Type: part.TypePromptList, Role: part.RolePromptFragments,
		Content: list,
	}}

	named := slotsByApp[SillyTavern]
	for _, group := range []struct {
		role  part.Role
		slots []slot
	}{
		{part.RoleSamplerSettings, named.samplers},
		{part.RoleCompletionSettings, named.completion},
		{part.RoleAdvancedSettings, named.advanced},
	} {
		if element, filled := settingsPart(group.role, source, group.slots); filled {
			parts = append(parts, element)
		}
	}
	if element, filled := nudgesPart(source, named.nudges); filled {
		parts = append(parts, element)
	}

	scripts, scriptFields := readSillyTavernScripts(source)
	if len(scripts) > 0 {
		parts = append(parts, part.Part{
			ID: uuid.New(), Type: part.TypeScriptList, Role: part.RoleRegexScripts,
			Content: part.ScriptList{Scripts: scripts},
		})
	}

	return format.Parsed{
		Type: Type, Format: SillyTavernID,
		Parts: parts,
		Remainder: sillyTavernPreservation.remainder(
			source, leftovers,
			scriptLeftovers(scripts, sillyTavernScriptNamespace, scriptFields),
		),
	}, nil
}
