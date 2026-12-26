package modules

import (
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

func TestAppsGetExpressionsAsCharX(t *testing.T) {
	t.Parallel()
	registry, err := Registry()
	if err != nil {
		t.Fatal(err)
	}
	offered := registry.OfferedFormats(format.CapabilitySubject{Type: "character", Parts: []part.Part{
		{ID: uuid.New(), Type: part.TypeTextSet, Role: part.RoleGreetings, Content: part.TextSet{
			Texts: []part.TextItem{{ID: uuid.New(), Text: "Hello"}},
		}},
		{ID: uuid.New(), Type: part.TypeImageSet, Role: part.RoleExpressions, Content: part.ImageSet{
			Images: []part.ImageItem{{ID: uuid.New(), MediaID: uuid.New(), Name: "joy"}},
		}},
	}})
	want := map[string]string{"sillytavern": "charx", "lumiverse": "charx"}
	for _, picked := range format.AppFormats(offered, registry) {
		if wanted, checked := want[picked.ID]; checked && picked.Format != wanted {
			t.Errorf("%s gets %s, want %s", picked.ID, picked.Format, wanted)
		}
	}
}

func TestTavernPresetOpensInBothApps(t *testing.T) {
	t.Parallel()
	registry, err := Registry()
	if err != nil {
		t.Fatal(err)
	}
	temperature := 0.8
	offered := registry.OfferedFormats(format.CapabilitySubject{
		Type: "preset", OriginalFormat: "preset_sillytavern", Parts: []part.Part{
			{ID: uuid.New(), Type: part.TypePromptList, Role: part.RolePromptFragments, Content: part.PromptList{
				Fragments: []part.PromptFragment{{ID: uuid.New(), Text: "Be brief."}},
			}},
			{ID: uuid.New(), Type: part.TypeSettingGroup, Role: part.RoleSamplerSettings, Content: part.SettingGroup{
				Settings: []part.Setting{{
					ID: uuid.New(), Name: "temperature", Type: part.SettingNumber, Value: &part.Value{Number: &temperature},
				}},
			}},
		},
	})
	apps := format.AppFormats(offered, registry)
	if len(apps) != 2 || apps[0].ID != "sillytavern" || apps[1].ID != "lumiverse" {
		t.Fatalf("apps = %+v, want SillyTavern and Lumiverse", apps)
	}
	if apps[0].FileOnly || apps[0].Note != "" {
		t.Errorf("SillyTavern = %+v, want no note", apps[0])
	}
	if !apps[1].FileOnly || apps[1].Note == "" {
		t.Errorf("Lumiverse = %+v, want a file only and a note on what is lost", apps[1])
	}
}
