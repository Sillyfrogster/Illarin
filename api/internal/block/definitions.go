package block

import "slices"

type DefinitionID string

const (
	CharacterCore         DefinitionID = "character_core"
	LorebookCore          DefinitionID = "lorebook_core"
	PresetCore            DefinitionID = "preset_core"
	PresetSettings        DefinitionID = "settings"
	PresetVariables       DefinitionID = "variables"
	PresetScripts         DefinitionID = "scripts"
	PresetNudges          DefinitionID = "nudges"
	ThemeCore             DefinitionID = "theme_core"
	ThemeStylesheet       DefinitionID = "stylesheet"
	PackCore              DefinitionID = "pack_core"
	ExtensionPermissions  DefinitionID = "extension_permissions"
	ExtensionSource       DefinitionID = "extension_source"
	ExtensionDependencies DefinitionID = "extension_dependencies"
	ExtensionAdditions    DefinitionID = "extension_additions"
	Messages              DefinitionID = "messages"
	Expressions           DefinitionID = "expressions"
	Lorebook              DefinitionID = "lorebook"
	ModelInstructions     DefinitionID = "model_instructions"
	Gallery               DefinitionID = "gallery"
	AuthorNotes           DefinitionID = "author_notes"
)

type Definition struct {
	ID       DefinitionID
	Title    string
	Required bool
	Elements []DefinedElement
}

type DefinedElement struct {
	Role     Role
	Type     Type
	Options  Options
	Pinned   bool
	FromFile bool
}

var character = []Definition{
	{
		ID:       CharacterCore,
		Title:    "The character",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleDescription, Type: TypeProse, Options: Options{Display: DisplayRich}, Pinned: true},
			{Role: RolePersonality, Type: TypeProse, Options: Options{Display: DisplayRich}, Pinned: true},
			{Role: RoleScenario, Type: TypeProse, Options: Options{Display: DisplayRich}, Pinned: true},
		},
	},
	{
		ID:       Messages,
		Title:    "Greetings and examples",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleGreetings, Type: TypeTextSet, Options: Options{Display: DisplayRich}, Pinned: true},
			{Role: RoleExampleDialogue, Type: TypeDialogueSample, Pinned: true},
			{Role: RoleGroupGreetings, Type: TypeTextSet, Options: Options{Display: DisplayRich}},
		},
	},
	{
		ID:    Expressions,
		Title: "Expressions",
		Elements: []DefinedElement{
			{Role: RoleExpressions, Type: TypeImageSet, Options: Options{ItemSize: ItemSmall}},
		},
	},
	{
		ID:       Lorebook,
		Title:    "Lorebook",
		Elements: []DefinedElement{{Role: RoleLorebookEntries, Type: TypeEntryTable}},
	},
	{
		ID:    ModelInstructions,
		Title: "Model instructions",
		Elements: []DefinedElement{
			{Role: RoleSystemPrompt, Type: TypeProse, Options: Options{Display: DisplayVerbatim}},
			{Role: RolePostHistoryInstructions, Type: TypeProse, Options: Options{Display: DisplayVerbatim}},
		},
	},
}

var lorebook = []Definition{
	{
		ID:       LorebookCore,
		Title:    "Entries",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleLorebookEntries, Type: TypeEntryTable, Pinned: true},
		},
	},
}

var preset = []Definition{
	{
		ID:       PresetCore,
		Title:    "Prompt fragments",
		Required: true,
		Elements: []DefinedElement{
			{Role: RolePromptFragments, Type: TypePromptList, Pinned: true},
		},
	},
	{
		ID:    PresetSettings,
		Title: "Settings",
		Elements: []DefinedElement{
			{Role: RoleSamplerSettings, Type: TypeSettingGroup},
			{Role: RoleCompletionSettings, Type: TypeSettingGroup},
			{Role: RoleAdvancedSettings, Type: TypeSettingGroup},
		},
	},
	{
		ID:       PresetVariables,
		Title:    "Variables",
		Elements: []DefinedElement{{Role: RolePromptVariables, Type: TypeVariableSchema}},
	},
	{
		ID:       PresetScripts,
		Title:    "Regex scripts",
		Elements: []DefinedElement{{Role: RoleRegexScripts, Type: TypeScriptList}},
	},
	{
		ID:    PresetNudges,
		Title: "Nudges",
		Elements: []DefinedElement{
			{Role: RolePromptNudges, Type: TypeTextSet, Options: Options{Display: DisplayVerbatim}},
		},
	},
}

var theme = []Definition{
	{
		ID:       ThemeCore,
		Title:    "Palette",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleThemeTokens, Type: TypeColorSet, Pinned: true},
			{Role: RoleThemeControls, Type: TypeSettingGroup, Pinned: true},
		},
	},
	{
		ID:       ThemeStylesheet,
		Title:    "Stylesheets",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleStylesheets, Type: TypeStylesheetSet, Pinned: true},
		},
	},
}

var pack = []Definition{
	{
		ID:       PackCore,
		Title:    "In this pack",
		Required: true,
		Elements: []DefinedElement{
			{Role: RolePackItems, Type: TypeRecordList, Pinned: true},
		},
	},
}

var extension = []Definition{
	{
		ID:       ExtensionPermissions,
		Title:    "Permissions",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleExtensionGrantedPermissions, Type: TypeTextSet, Options: Options{Display: DisplayRich}, Pinned: true, FromFile: true},
			{Role: RoleExtensionApprovedPermissions, Type: TypeTextSet, Options: Options{Display: DisplayRich}, Pinned: true, FromFile: true},
		},
	},
	{
		ID:       ExtensionAdditions,
		Title:    "What it adds",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleExtensionAdditions, Type: TypeFieldList, Pinned: true, FromFile: true},
		},
	},
	{
		ID:       ExtensionDependencies,
		Title:    "Dependencies",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleExtensionDependencies, Type: TypeTextSet, Options: Options{Display: DisplayVerbatim}, Pinned: true, FromFile: true},
		},
	},
	{
		ID:       ExtensionSource,
		Title:    "Version and source",
		Required: true,
		Elements: []DefinedElement{
			{Role: RoleExtensionDetails, Type: TypeFieldList, Pinned: true, FromFile: true},
			{Role: RoleExtensionLinks, Type: TypeLinkList, Pinned: true, FromFile: true},
		},
	},
}

var shared = []Definition{
	{
		ID:       Gallery,
		Title:    "Gallery",
		Elements: []DefinedElement{{Role: RoleGallery, Type: TypeImageSet, Options: Options{ItemSize: ItemMedium}}},
	},
	{
		ID:    AuthorNotes,
		Title: "Creator’s notes",
		Elements: []DefinedElement{
			{Role: RoleCreatorNotes, Type: TypeProse, Options: Options{Display: DisplayRich}},
		},
	},
}

var definitions = map[string][]Definition{
	"character": character,
	"lorebook":  lorebook,
	"preset":    preset,
	"theme":     theme,
	"pack":      pack,
	"extension": extension,
}

func Definitions(workType string) ([]Definition, bool) {
	own, ok := definitions[workType]
	if !ok {
		return nil, false
	}
	return slices.Concat(own, shared), true
}

func Types() []string {
	types := make([]string, 0, len(definitions))
	for workType := range definitions {
		types = append(types, workType)
	}
	return types
}

func (id DefinitionID) Definition(workType string) (Definition, bool) {
	definitions, ok := Definitions(workType)
	if !ok {
		return Definition{}, false
	}
	for _, definition := range definitions {
		if definition.ID == id {
			return definition, true
		}
	}
	return Definition{}, false
}

func (d Definition) element(role Role) (DefinedElement, bool) {
	for _, defined := range d.Elements {
		if defined.Role == role {
			return defined, true
		}
	}
	return DefinedElement{}, false
}

func placeOf(workType string, role Role) (Definition, DefinedElement, bool) {
	definitions, _ := Definitions(workType)
	for _, definition := range definitions {
		if defined, ok := definition.element(role); ok {
			return definition, defined, true
		}
	}
	return Definition{}, DefinedElement{}, false
}
