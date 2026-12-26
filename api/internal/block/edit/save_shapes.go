package edit

import "encoding/json"

// SavePartRequest leaves content out to add an empty part the work does not have yet
type SavePartRequest struct {
	AllowedApps       *[]string       `json:"allowedApps,omitempty"`
	Content           json.RawMessage `json:"content,omitempty" tstype:"ProseContent | TextSetContent | FieldListContent | DialogueSampleContent | ImageSetContent | LinkListContent | EntryTableContent | PromptListContent | VariableSchemaContent | SettingGroupContent | ScriptListContent | ColorSetContent | StylesheetSetContent | RecordListContent"`
	MakePromptsPublic *bool           `json:"makePromptsPublic,omitempty"`
}

type PromptsMadePublicRefusal struct {
	Code    PromptsMadePublicRefusalCode `json:"code" tstype:"'prompts_made_public',required"`
	Error   string                       `json:"error"`
	Prompts []string                     `json:"prompts"`
}

type PromptsMadePublicRefusalCode string

const (
	PromptsMadePublicRefusalCodePromptsMadePublic PromptsMadePublicRefusalCode = "prompts_made_public"
)
