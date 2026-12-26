package theme

import (
	"encoding/json"

	"github.com/Sillyfrogster/Illarin/api/internal/part"
)

func readSetting(raw json.RawMessage, valueType part.SettingType) (*part.Value, bool) {
	if string(raw) == "null" {
		return nil, true
	}
	switch valueType {
	case part.SettingNumber:
		var value float64
		if json.Unmarshal(raw, &value) == nil {
			return &part.Value{Number: &value}, true
		}
	case part.SettingBoolean:
		var value bool
		if json.Unmarshal(raw, &value) == nil {
			return &part.Value{Boolean: &value}, true
		}
	case part.SettingText:
		var value string
		if json.Unmarshal(raw, &value) == nil {
			return &part.Value{Text: &value}, true
		}
	case part.SettingStrings:
		var value []string
		if json.Unmarshal(raw, &value) == nil {
			return &part.Value{Strings: value}, true
		}
	}
	return nil, false
}

func writeSetting(setting part.Setting) json.RawMessage {
	if setting.Value == nil {
		return json.RawMessage("null")
	}
	switch setting.Type {
	case part.SettingNumber:
		if setting.Value.Number != nil {
			return raw(*setting.Value.Number)
		}
	case part.SettingBoolean:
		if setting.Value.Boolean != nil {
			return raw(*setting.Value.Boolean)
		}
	case part.SettingText:
		if setting.Value.Text != nil {
			return raw(*setting.Value.Text)
		}
	case part.SettingStrings:
		return raw(setting.Value.Strings)
	}
	return json.RawMessage("null")
}

func themeSettings(fileContent part.Content) []part.Setting {
	group, ok := fileContent.(part.SettingGroup)
	if !ok {
		return nil
	}
	return group.Settings
}
