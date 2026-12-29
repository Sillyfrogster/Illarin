package format

// preservedLabels says what each namespace of preserved data holds, keyed by the name a file carried it under
var preservedLabels = map[string]string{
	"card":                        "Other card details, such as its own tags",
	"character_book":              "Extra lorebook details",
	"chub":                        "Chub metadata",
	"tavern_helper":               "TavernHelper scripts",
	"risuai":                      "Details for another app",
	"lumiverse_modules":           "Lumiverse modules",
	"landing_perspective_layers":  "Perspective layers",
	"regex_scripts":               "Extra regex script details",
	"lumiverse_regex_scripts":     "Extra regex script details",
	"lumiverse_world_book":        "Lumiverse lorebook details",
	"lumiverse_main_greeting":     "The main cover's greeting",
	"lorebook_entry":              "Extra entry details",
	"lorebook_sillytavern_entry":  "Extra entry details",
	"lorebook_lumiverse_entry":    "Extra entry details",
	"preset_sillytavern_unlisted": "Prompts left out of the order",
	"preset_sillytavern":          "Other preset details",
	"preset_sillytavern_prompt":   "Extra prompt details",
	"preset_sillytavern_script":   "Extra regex script details",
	"preset_lumiverse_block":      "Extra prompt details",
	"preset_lumiverse_category":   "Extra section details",
	"preset_lumiverse_variable":   "Extra choice details",
	"preset_lumiverse_script":     "Extra regex script details",
	"theme_lumiverse_component":   "Component code",
	"theme_lumiverse_asset":       "Extra picture details",
	"pack_lumiverse_item":         "Extra character details",
	"preset_lumiverse":            "Other preset details",
	"theme_sillytavern":           "Other theme details",
	"theme_lumiverse":             "Other theme details",
	"pack_lumiverse":              "Other pack details",
	"mes_example":                 "Spacing in the example chats",
	"alternate_fields":            "Extra text for looks",
}

// PreservedLabel names a namespace of preserved data in words a reader recognises
func PreservedLabel(namespace string) string {
	if label, known := preservedLabels[namespace]; known {
		return label
	}
	return namespace
}
