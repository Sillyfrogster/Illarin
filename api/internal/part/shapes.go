package part

import (
	"encoding/json"

	"github.com/google/uuid"
)

// WorkPart is one thing a work's file holds, sent under the role it plays
type WorkPart struct {
	Content  json.RawMessage  `json:"content" tstype:"ProseContent | TextSetContent | FieldListContent | DialogueSampleContent | ImageSetContent | LinkListContent | EntryTableContent | PromptListContent | VariableSchemaContent | SettingGroupContent | ScriptListContent | ColorSetContent | StylesheetSetContent | RecordListContent"`
	Display  *WorkPartDisplay `json:"display,omitempty"`
	FromFile bool             `json:"fromFile"`
	Hidden   bool             `json:"hidden"`
	IsEmpty  bool             `json:"isEmpty"`
	Label    string           `json:"label"`
	Type     PartType         `json:"type"`
}

type WorkPartDisplay string

const (
	WorkPartDisplayRich     WorkPartDisplay = "rich"
	WorkPartDisplayVerbatim WorkPartDisplay = "verbatim"
)

type ColorSetContent struct {
	Modes []struct {
		Colors []struct {
			Id    *uuid.UUID `json:"id,omitempty"`
			Name  string     `json:"name"`
			Value string     `json:"value"`
		} `json:"colors"`
		Name *string `json:"name,omitempty"`
	} `json:"modes"`
}

type EntryTableContent struct {
	Entries []struct {
		CaseSensitive *bool                             `json:"caseSensitive,omitempty"`
		Constant      *bool                             `json:"constant,omitempty"`
		Enabled       bool                              `json:"enabled"`
		Id            *uuid.UUID                        `json:"id,omitempty"`
		Keys          []string                          `json:"keys"`
		Name          *string                           `json:"name,omitempty"`
		Order         *int                              `json:"order,omitempty"`
		Position      *EntryTableContentEntriesPosition `json:"position,omitempty"`
		Recursion     *struct {
			DelayUntil *bool `json:"delayUntil,omitempty"`
			Exclude    *bool `json:"exclude,omitempty"`
			Prevent    *bool `json:"prevent,omitempty"`
		} `json:"recursion,omitempty"`
		SecondaryKeys *[]string `json:"secondaryKeys,omitempty"`
		Selective     *bool     `json:"selective,omitempty"`
		Text          string    `json:"text"`
	} `json:"entries"`
}

type EntryTableContentEntriesPosition string

const (
	EntryTableContentEntriesPositionAfterCharacter  EntryTableContentEntriesPosition = "after_character"
	EntryTableContentEntriesPositionBeforeCharacter EntryTableContentEntriesPosition = "before_character"
)

type PromptListContent struct {
	Fragments []struct {
		Depth     *int                                 `json:"depth,omitempty"`
		Enabled   bool                                 `json:"enabled"`
		GroupId   *uuid.UUID                           `json:"groupId,omitempty"`
		Id        *uuid.UUID                           `json:"id,omitempty"`
		Marker    *string                              `json:"marker,omitempty"`
		Name      *string                              `json:"name,omitempty"`
		Placement *PromptListContentFragmentsPlacement `json:"placement,omitempty"`
		Private   *bool                                `json:"private,omitempty"`
		Role      *PromptListContentFragmentsRole      `json:"role,omitempty"`
		Text      string                               `json:"text"`
	} `json:"fragments"`
	Groups []struct {
		Id   *uuid.UUID `json:"id,omitempty"`
		Name string     `json:"name"`
	} `json:"groups"`
}

type PromptListContentFragmentsPlacement string

const (
	PromptListContentFragmentsPlacementInHistory   PromptListContentFragmentsPlacement = "in_history"
	PromptListContentFragmentsPlacementPostHistory PromptListContentFragmentsPlacement = "post_history"
	PromptListContentFragmentsPlacementPreHistory  PromptListContentFragmentsPlacement = "pre_history"
)

type PromptListContentFragmentsRole string

const (
	PromptListContentFragmentsRoleAssistant       PromptListContentFragmentsRole = "assistant"
	PromptListContentFragmentsRoleAssistantAppend PromptListContentFragmentsRole = "assistant_append"
	PromptListContentFragmentsRoleSystem          PromptListContentFragmentsRole = "system"
	PromptListContentFragmentsRoleUser            PromptListContentFragmentsRole = "user"
	PromptListContentFragmentsRoleUserAppend      PromptListContentFragmentsRole = "user_append"
)

type RecordListContent struct {
	LoomItems []json.RawMessage `json:"loomItems,omitempty"`
	LoomTools []json.RawMessage `json:"loomTools,omitempty"`
	Records   []struct {
		AuthorName       string                                 `json:"authorName"`
		AvatarUrl        *uuid.UUID                             `json:"avatarUrl,omitempty"`
		GenderIdentity   RecordListContentRecordsGenderIdentity `json:"genderIdentity"`
		Id               *uuid.UUID                             `json:"id,omitempty"`
		LumiaBehavior    string                                 `json:"lumiaBehavior"`
		LumiaDefinition  string                                 `json:"lumiaDefinition"`
		LumiaName        string                                 `json:"lumiaName"`
		LumiaPersonality string                                 `json:"lumiaPersonality"`
		Version          int                                    `json:"version"`
	} `json:"records"`
	RegexScripts []json.RawMessage       `json:"regexScripts,omitempty"`
	Schema       RecordListContentSchema `json:"schema" tstype:"'lumia',required"`
}

type RecordListContentRecordsGenderIdentity int

const (
	RecordListContentRecordsGenderIdentityN0 RecordListContentRecordsGenderIdentity = 0
	RecordListContentRecordsGenderIdentityN1 RecordListContentRecordsGenderIdentity = 1
	RecordListContentRecordsGenderIdentityN2 RecordListContentRecordsGenderIdentity = 2
)

type RecordListContentSchema string

const (
	RecordListContentSchemaLumia RecordListContentSchema = "lumia"
)

type ScriptListContent struct {
	Scripts []struct {
		Affects     *[]ScriptListContentScriptsAffects `json:"affects,omitempty"`
		Description *string                            `json:"description,omitempty"`
		Enabled     bool                               `json:"enabled"`
		Find        string                             `json:"find"`
		Flags       *string                            `json:"flags,omitempty"`
		Id          *uuid.UUID                         `json:"id,omitempty"`
		MaxDepth    *int                               `json:"maxDepth,omitempty"`
		MinDepth    *int                               `json:"minDepth,omitempty"`
		Name        *string                            `json:"name,omitempty"`
		Replace     string                             `json:"replace"`
		RunOnEdit   *bool                              `json:"runOnEdit,omitempty"`
		Targets     *[]ScriptListContentScriptsTargets `json:"targets,omitempty"`
		Trim        *[]string                          `json:"trim,omitempty"`
	} `json:"scripts"`
}

type ScriptListContentScriptsAffects string

const (
	ScriptListContentScriptsAffectsDisplay ScriptListContentScriptsAffects = "display"
	ScriptListContentScriptsAffectsMessage ScriptListContentScriptsAffects = "message"
	ScriptListContentScriptsAffectsPrompt  ScriptListContentScriptsAffects = "prompt"
)

type ScriptListContentScriptsTargets string

const (
	ScriptListContentScriptsTargetsLorebook     ScriptListContentScriptsTargets = "lorebook"
	ScriptListContentScriptsTargetsModelOutput  ScriptListContentScriptsTargets = "model_output"
	ScriptListContentScriptsTargetsReasoning    ScriptListContentScriptsTargets = "reasoning"
	ScriptListContentScriptsTargetsSlashCommand ScriptListContentScriptsTargets = "slash_command"
	ScriptListContentScriptsTargetsUserInput    ScriptListContentScriptsTargets = "user_input"
)

type SettingGroupContent struct {
	Settings []struct {
		Choices *[]string                       `json:"choices,omitempty"`
		Id      *uuid.UUID                      `json:"id,omitempty"`
		Label   *string                         `json:"label,omitempty"`
		Name    string                          `json:"name"`
		Type    SettingGroupContentSettingsType `json:"type"`
		Value   *TypedValue                     `json:"value,omitempty"`
	} `json:"settings"`
}

type SettingGroupContentSettingsType string

const (
	SettingGroupContentSettingsTypeBoolean    SettingGroupContentSettingsType = "boolean"
	SettingGroupContentSettingsTypeNumber     SettingGroupContentSettingsType = "number"
	SettingGroupContentSettingsTypeStringList SettingGroupContentSettingsType = "string_list"
	SettingGroupContentSettingsTypeText       SettingGroupContentSettingsType = "text"
)

type StylesheetSetContent struct {
	Works []struct {
		Data      []byte     `json:"data,omitempty"`
		File      *uuid.UUID `json:"file,omitempty"`
		Bytes     int64      `json:"bytes,omitempty"`
		Id        *uuid.UUID `json:"id,omitempty"`
		MediaType *string    `json:"mediaType,omitempty"`
		Path      string     `json:"path"`
	} `json:"assets"`
	Global      string `json:"global"`
	Stylesheets []struct {
		Css     string     `json:"css"`
		Enabled bool       `json:"enabled"`
		Id      *uuid.UUID `json:"id,omitempty"`
		Name    string     `json:"name"`
	} `json:"stylesheets"`
}

type TypedValue struct {
	Boolean *bool      `json:"boolean,omitempty"`
	Number  *float32   `json:"number,omitempty"`
	Strings *[]string  `json:"strings,omitempty"`
	Numbers *[]float32 `json:"numbers,omitempty"`
	Text    *string    `json:"text,omitempty"`
}

type VariableSchemaContent struct {
	Variables []struct {
		Default     *TypedValue `json:"default,omitempty"`
		Description *string     `json:"description,omitempty"`
		FragmentId  *uuid.UUID  `json:"fragmentId,omitempty"`
		Id          *uuid.UUID  `json:"id,omitempty"`
		Label       *string     `json:"label,omitempty"`
		Name        string      `json:"name"`
		Options     *[]struct {
			Key   *string `json:"key,omitempty"`
			Label string  `json:"label"`
			Value string  `json:"value"`
		} `json:"options,omitempty"`
		Range *struct {
			Max  *float32 `json:"max,omitempty"`
			Min  *float32 `json:"min,omitempty"`
			Step *float32 `json:"step,omitempty"`
		} `json:"range,omitempty"`
		Rows      *int                                 `json:"rows,omitempty"`
		Separator *string                              `json:"separator,omitempty"`
		Value     *TypedValue                          `json:"value,omitempty"`
		Widget    VariableSchemaContentVariablesWidget `json:"widget"`
	} `json:"variables"`
}

type VariableSchemaContentVariablesWidget string

const (
	VariableSchemaContentVariablesWidgetMultiselect VariableSchemaContentVariablesWidget = "multiselect"
	VariableSchemaContentVariablesWidgetNumber      VariableSchemaContentVariablesWidget = "number"
	VariableSchemaContentVariablesWidgetRange       VariableSchemaContentVariablesWidget = "range"
	VariableSchemaContentVariablesWidgetSelect      VariableSchemaContentVariablesWidget = "select"
	VariableSchemaContentVariablesWidgetSlider      VariableSchemaContentVariablesWidget = "slider"
	VariableSchemaContentVariablesWidgetSwitch      VariableSchemaContentVariablesWidget = "switch"
	VariableSchemaContentVariablesWidgetText        VariableSchemaContentVariablesWidget = "text"
	VariableSchemaContentVariablesWidgetTextarea    VariableSchemaContentVariablesWidget = "textarea"
)

type ProseContent struct {
	Text string `json:"text"`
}

type TextSetContent struct {
	Texts []struct {
		Id   *uuid.UUID `json:"id,omitempty"`
		Name *string    `json:"name,omitempty"`
		Text string     `json:"text"`
	} `json:"texts"`
}

type DialogueSampleContent struct {
	Turns []struct {
		Id      *uuid.UUID `json:"id,omitempty"`
		Speaker string     `json:"speaker"`
		Text    string     `json:"text"`
	} `json:"turns"`
}

// text left empty stays the character's own
type Look struct {
	FileID      string     `json:"fileId,omitempty"`
	Description string     `json:"description,omitempty"`
	Personality string     `json:"personality,omitempty"`
	Scenario    string     `json:"scenario,omitempty"`
	Greeting    *uuid.UUID `json:"greeting,omitempty"`
}

type ImageSetContent struct {
	Images []struct {
		Id                *uuid.UUID `json:"id,omitempty"`
		MediaId           uuid.UUID  `json:"mediaId"`
		Name              *string    `json:"name,omitempty"`
		OmitFromDownloads *bool      `json:"omitFromDownloads,omitempty"`
		Look              *Look      `json:"look,omitempty"`
	} `json:"images"`
}

type FieldListContent struct {
	Fields []struct {
		Id    *uuid.UUID `json:"id,omitempty"`
		Name  *string    `json:"name,omitempty"`
		Value string     `json:"value"`
	} `json:"fields"`
}

type LinkListContent struct {
	Links []struct {
		Id    *uuid.UUID `json:"id,omitempty"`
		Label *string    `json:"label,omitempty"`
		Note  *string    `json:"note,omitempty"`
		Url   string     `json:"url"`
	} `json:"links"`
}

type PartType string

const (
	PartTypeColorSet       PartType = "color_set"
	PartTypeDialogueSample PartType = "dialogue_sample"
	PartTypeEntryTable     PartType = "entry_table"
	PartTypeFieldList      PartType = "field_list"
	PartTypeImageSet       PartType = "image_set"
	PartTypeLinkList       PartType = "link_list"
	PartTypePromptList     PartType = "prompt_list"
	PartTypeProse          PartType = "prose"
	PartTypeRecordList     PartType = "record_list"
	PartTypeScriptList     PartType = "script_list"
	PartTypeSettingGroup   PartType = "setting_group"
	PartTypeStylesheetSet  PartType = "stylesheet_set"
	PartTypeTextSet        PartType = "text_set"
	PartTypeVariableSchema PartType = "variable_schema"
)
