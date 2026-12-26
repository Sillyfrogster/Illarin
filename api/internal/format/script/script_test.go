package script

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/google/uuid"
)

func TestScriptsComeBack(t *testing.T) {
	t.Parallel()
	for layout, listed := range map[Layout][]string{
		SillyTavern: {
			`{"id":"a","scriptName":"Both","findRegex":"/cat/gi","replaceString":"","trimStrings":[],"placement":[2,6],
				"disabled":false,"markdownOnly":true,"promptOnly":true,"runOnEdit":false,"substituteRegex":1}`,
			`{"id":"b","scriptName":"Saved","findRegex":"/a/b","replaceString":"x","trimStrings":["y"],"placement":[1],
				"disabled":true,"markdownOnly":false,"promptOnly":false,"runOnEdit":true,"minDepth":2}`,
		},
		Lumiverse: {
			`{"name":"Saved","find_regex":"cat","flags":"gi","replace_string":"","placement":["ai_output","reasoning"],
				"target":["response"],"disabled":false,"run_on_edit":false,"sort_order":3,"substitute_macros":"raw"}`,
			`{"name":"Both","find_regex":"a","flags":"","replace_string":"x","placement":["world_info"],
				"target":["display","prompt"],"disabled":true,"run_on_edit":true,"sort_order":5,"max_depth":4}`,
		},
	} {
		raw := make([]json.RawMessage, len(listed))
		for index, one := range listed {
			raw[index] = json.RawMessage(one)
		}
		scripts, kept := Read(layout, raw)
		written := Write(layout, scripts, func(id uuid.UUID) Kept { return Kept{Layout: layout, Fields: kept[id]} })
		for index, one := range listed {
			var got, want any
			_ = json.Unmarshal(keys.Must(written[index]), &got)
			_ = json.Unmarshal([]byte(one), &want)
			if !reflect.DeepEqual(got, want) {
				t.Errorf("wrote %s, want %s", keys.Must(written[index]), one)
			}
		}
	}
}

func TestFlagsAreReadFromThePattern(t *testing.T) {
	t.Parallel()
	scripts, _ := Read(SillyTavern, []json.RawMessage{json.RawMessage(`{"findRegex":"/cat/g"}`)})
	if scripts[0].Find != "cat" || scripts[0].Flags != "g" {
		t.Errorf("read %q with the flags %q, want them apart", scripts[0].Find, scripts[0].Flags)
	}
}
