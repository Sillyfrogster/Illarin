package block

import (
	"encoding/json"
	"slices"
	"testing"
)

func TestAStringListSettingKeepsItsItemsVerbatimAndInOrder(t *testing.T) {
	t.Parallel()
	raw := json.RawMessage(`{"settings":[
		{"name":"customStopStrings","type":"string_list",
		 "value":{"strings":["</end>","  ","</end>","\n"]}},
		{"name":"clearedOnPurpose","type":"string_list","value":{"strings":[]}},
		{"name":"neverTouched","type":"string_list"}
	]}`)
	content, err := DecodeContent(TypeSettingGroup, raw)
	if err != nil {
		t.Fatalf("read a settings group: %v", err)
	}
	group, ok := content.(SettingGroup)
	if !ok {
		t.Fatalf("content = %T, want a settings group", content)
	}
	if len(group.Settings) != 3 {
		t.Fatalf("read %d settings, want three", len(group.Settings))
	}

	kept := group.Settings[0]
	if kept.Value == nil {
		t.Fatal("the supplied list came back as a setting nobody supplied")
	}
	want := []string{"</end>", "  ", "</end>", "\n"}
	if !slices.Equal(kept.Value.Strings, want) {
		t.Errorf("strings = %q, want %q kept as they were written", kept.Value.Strings, want)
	}

	cleared := group.Settings[1]
	if cleared.Value == nil {
		t.Fatal("a list emptied on purpose reads as a setting nobody supplied")
	}
	if len(cleared.Value.Strings) != 0 {
		t.Errorf("strings = %q, want the empty list", cleared.Value.Strings)
	}

	if group.Settings[2].Value != nil {
		t.Errorf("value = %+v, want nothing for a setting nobody supplied",
			group.Settings[2].Value)
	}
}

func TestASettingNobodySuppliedSurvivesStorage(t *testing.T) {
	t.Parallel()
	group := SettingGroup{Settings: []Setting{
		{ID: NewItemID(), Name: "temperature", Type: SettingNumber},
		{ID: NewItemID(), Name: "customStopStrings", Type: SettingStrings,
			Value: &Value{Strings: []string{}}},
	}}
	stored, err := json.Marshal(group)
	if err != nil {
		t.Fatalf("write a settings group: %v", err)
	}
	read, err := schemas[TypeSettingGroup].read(schemas[TypeSettingGroup].version(), stored)
	if err != nil {
		t.Fatalf("read a settings group back: %v", err)
	}
	back, ok := read.(SettingGroup)
	if !ok {
		t.Fatalf("content = %T, want a settings group", read)
	}
	if back.Settings[0].Value != nil {
		t.Errorf("value = %+v, want nothing for a setting nobody supplied",
			back.Settings[0].Value)
	}
	if back.Settings[1].Value == nil {
		t.Error("a list emptied on purpose came back as a setting nobody supplied")
	}
}
