package part

import "slices"

// Definition is one part a type of work can hold, listed in the order a page shows them
type Definition struct {
	Role    Role
	Type    Type
	Options Options
	// Pinned parts are on every work of the type, empty until written
	Pinned bool
	// FromFile parts change only with a new upload
	FromFile bool
}

var (
	rich     = Options{Display: DisplayRich}
	verbatim = Options{Display: DisplayVerbatim}
)

var definitions = map[string][]Definition{
	"character": {
		{Role: RoleDescription, Type: TypeProse, Options: rich, Pinned: true},
		{Role: RolePersonality, Type: TypeProse, Options: rich, Pinned: true},
		{Role: RoleScenario, Type: TypeProse, Options: rich, Pinned: true},
		{Role: RoleGreetings, Type: TypeTextSet, Options: rich, Pinned: true},
		{Role: RoleExampleDialogue, Type: TypeDialogueSample, Pinned: true},
		{Role: RoleGroupGreetings, Type: TypeTextSet, Options: rich},
		{Role: RoleExpressions, Type: TypeImageSet, Options: Options{ItemSize: ItemSmall}},
		{Role: RoleLooks, Type: TypeImageSet, Options: Options{ItemSize: ItemMedium}, FromFile: true},
		{Role: RoleLorebookEntries, Type: TypeEntryTable},
		{Role: RoleRegexScripts, Type: TypeScriptList},
		{Role: RoleSystemPrompt, Type: TypeProse, Options: verbatim},
		{Role: RolePostHistoryInstructions, Type: TypeProse, Options: verbatim},
	},
	"lorebook": {
		{Role: RoleLorebookEntries, Type: TypeEntryTable, Pinned: true},
	},
	"preset": {
		{Role: RolePromptFragments, Type: TypePromptList, Pinned: true},
		{Role: RoleSamplerSettings, Type: TypeSettingGroup},
		{Role: RoleCompletionSettings, Type: TypeSettingGroup},
		{Role: RoleAdvancedSettings, Type: TypeSettingGroup},
		{Role: RolePromptVariables, Type: TypeVariableSchema},
		{Role: RoleRegexScripts, Type: TypeScriptList},
		{Role: RolePromptNudges, Type: TypeTextSet, Options: verbatim},
	},
	"theme": {
		{Role: RoleThemeTokens, Type: TypeColorSet, Pinned: true},
		{Role: RoleThemeControls, Type: TypeSettingGroup, Pinned: true},
		{Role: RoleStylesheets, Type: TypeStylesheetSet, Pinned: true},
	},
	"pack": {
		{Role: RolePackItems, Type: TypeRecordList, Pinned: true},
	},
	"extension": {
		{Role: RoleExtensionGrantedPermissions, Type: TypeTextSet, Options: rich, FromFile: true},
		{Role: RoleExtensionApprovedPermissions, Type: TypeTextSet, Options: rich, FromFile: true},
		{Role: RoleExtensionAdditions, Type: TypeFieldList, FromFile: true},
		{Role: RoleExtensionDependencies, Type: TypeTextSet, Options: verbatim, FromFile: true},
		{Role: RoleExtensionDetails, Type: TypeFieldList, FromFile: true},
		{Role: RoleExtensionLinks, Type: TypeLinkList, FromFile: true},
	},
}

var shared = []Definition{
	{Role: RoleGallery, Type: TypeImageSet, Options: Options{ItemSize: ItemMedium}},
	{Role: RoleCreatorNotes, Type: TypeProse, Options: rich},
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

func definitionOf(workType string, role Role) (Definition, bool) {
	defined, _ := Definitions(workType)
	if at := slices.IndexFunc(defined, func(one Definition) bool { return one.Role == role }); at >= 0 {
		return defined[at], true
	}
	return Definition{}, false
}
