package theme

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

func readSillyTavern(payload format.Payload) (format.Parsed, error) {
	source := maps.Clone(payload.Root)
	header := format.Header{}
	keys.Take(source, "name", &header.Name)

	colors := make([]part.Color, 0, len(sillyTavernColors))
	for _, name := range sillyTavernColors {
		var value string
		if keys.Take(source, name, &value) {
			colors = append(colors, part.Color{ID: part.NewItemID(), Name: name, Value: value})
		}
	}
	parts := []part.Part{{
		ID: uuid.New(), Type: part.TypeColorSet, Role: part.RoleThemeTokens,
		Content: part.ColorSet{Modes: []part.ColorMode{{Colors: colors}}},
	}}

	settings := make([]part.Setting, 0, len(sillyTavernControls))
	for _, slot := range sillyTavernControls {
		value, present := source[slot.name]
		if !present {
			continue
		}
		read, ok := readSetting(value, slot.settingType)
		if !ok {
			continue
		}
		delete(source, slot.name)
		settings = append(settings, part.Setting{
			ID: part.NewItemID(), Name: slot.name, Type: slot.settingType, Value: read,
		})
	}
	if len(settings) > 0 {
		parts = append(parts, part.Part{
			ID: uuid.New(), Type: part.TypeSettingGroup, Role: part.RoleThemeControls,
			Content: part.SettingGroup{Settings: settings},
		})
	}
	var css string
	if keys.Take(source, "custom_css", &css) {
		parts = append(parts, part.Part{
			ID: uuid.New(), Type: part.TypeStylesheetSet, Role: part.RoleStylesheets,
			Content: part.StylesheetSet{
				Global: css, Stylesheets: []part.Stylesheet{}, Files: []part.StylesheetFile{},
			},
		})
	}

	return format.Parsed{
		Type: Type, Format: SillyTavernID, Header: header, Parts: parts,
		Remainder: themeRemainder(sillyTavernNamespace, source),
	}, nil
}

func (SillyTavernModule) Write(_ context.Context, work format.ExportWork) (format.MainFile, error) {
	body := keepTheme(work.Preserved).body(sillyTavernNamespace)
	body["name"] = raw(work.Header.Name)

	if content, ok := work.Content(part.RoleThemeTokens); ok {
		if palette, isPalette := content.(part.ColorSet); isPalette {
			if len(palette.Modes) > 0 {
				for _, color := range palette.Modes[0].Colors {
					if color.Value != "" && slices.Contains(sillyTavernColors, color.Name) {
						body[color.Name] = raw(color.Value)
					}
				}
			}
		}
	}
	if content, ok := work.Content(part.RoleThemeControls); ok {
		for _, setting := range themeSettings(content) {
			if setting.Value != nil && slices.ContainsFunc(sillyTavernControls, func(slot namedSlot) bool {
				return slot.name == setting.Name
			}) {
				body[setting.Name] = writeSetting(setting)
			}
		}
	}
	if content, ok := work.Content(part.RoleStylesheets); ok {
		if styles, isStyles := content.(part.StylesheetSet); isStyles {
			if css := sillyTavernCSS(styles); css != "" {
				body["custom_css"] = raw(css)
			}
		}
	}

	document, err := json.Marshal(body)
	if err != nil {
		return format.MainFile{}, fmt.Errorf("write the SillyTavern theme: %w", err)
	}
	return format.MainFile{Body: document, MediaType: "application/json", Extension: ".json"}, nil
}

func sillyTavernCSS(styles part.StylesheetSet) string {
	enabled := make([]part.Stylesheet, 0, len(styles.Stylesheets))
	for _, sheet := range styles.Stylesheets {
		if sheet.Enabled && sheet.CSS != "" {
			enabled = append(enabled, sheet)
		}
	}
	if len(enabled) == 0 {
		return styles.Global
	}
	parts := make([]string, 0, len(enabled)+1)
	if styles.Global != "" {
		parts = append(parts, "/* Main stylesheet */\n"+styles.Global)
	}
	for _, sheet := range enabled {
		name := strings.TrimSpace(strings.ReplaceAll(sheet.Name, "*/", "* /"))
		if name == "" {
			name = "Component stylesheet"
		}
		parts = append(parts, fmt.Sprintf("/* Component: %s */\n%s", name, sheet.CSS))
	}
	return strings.Join(parts, "\n\n")
}
