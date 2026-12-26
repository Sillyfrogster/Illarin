package preset

import (
	"bytes"
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
)

func TestScriptTrimmingIsKept(t *testing.T) {
	t.Parallel()
	for _, trim := range []string{`[]`, `[" ","prefix"]`} {
		t.Run(trim, func(t *testing.T) {
			parsed := parse(t, strings.Replace(sillyTavernPreset, `"trimStrings": []`, `"trimStrings": `+trim, 1))
			for i, element := range parsed.Parts {
				stored, err := element.ContentJSON()
				if err != nil {
					t.Fatal(err)
				}
				parsed.Parts[i].Content, err = part.DecodeContent(element.Type, stored)
				if err != nil {
					t.Fatal(err)
				}
			}
			var body struct {
				Extensions struct {
					Scripts []map[string]json.RawMessage `json:"regex_scripts"`
				} `json:"extensions"`
			}
			if err := json.Unmarshal(write(t, SillyTavernModule{}, parsed).Body, &body); err != nil {
				t.Fatal(err)
			}
			if len(body.Extensions.Scripts) != 1 {
				t.Fatalf("exported %d scripts, want 1", len(body.Extensions.Scripts))
			}
			got := body.Extensions.Scripts[0]["trimStrings"]
			if string(got) != trim {
				t.Errorf("trimStrings = %s, want %s", got, trim)
			}
		})
	}
}

func TestSillyTavernMarkersAreWritten(t *testing.T) {
	t.Parallel()
	list := part.PromptList{Fragments: []part.PromptFragment{
		{ID: part.NewItemID(), Marker: "worldInfoBefore", Enabled: true},
		{ID: part.NewItemID(), Marker: "chatHistory", Enabled: true},
		{ID: part.NewItemID(), Marker: "chatHistory", Enabled: false},
		{ID: part.NewItemID(), Marker: "enhanceDefinitions", Text: "Add detail."},
		{ID: part.NewItemID(), Marker: "nsfw", Text: "Keep the tone."},
		{ID: part.NewItemID(), Name: "Instructions", Role: part.PromptSystem, Text: "Be brief.", Enabled: true},
	}}
	parsed := format.Parsed{Parts: []part.Part{{
		Type: part.TypePromptList, Role: part.RolePromptFragments, Content: list,
	}}}
	for _, fragment := range list.Fragments {
		if fragment.Marker == "" {
			continue
		}
		parsed.Remainder = append(parsed.Remainder, format.Remainder{
			Owner: format.OwnerItem, OwnerID: fragment.ID, Namespace: sillyTavernPromptNamespace,
			Payload: keys.Must(map[string]any{"system_prompt": false}),
		})
	}
	var body struct {
		Prompts []struct {
			Identifier   string `json:"identifier"`
			Marker       bool   `json:"marker"`
			SystemPrompt *bool  `json:"system_prompt"`
		}
		Orders []struct {
			Order []struct {
				Identifier string `json:"identifier"`
				Enabled    bool   `json:"enabled"`
			} `json:"order"`
		} `json:"prompt_order"`
	}
	if err := json.Unmarshal(write(t, SillyTavernModule{}, parsed).Body, &body); err != nil {
		t.Fatal(err)
	}
	if len(body.Prompts) != 5 || len(body.Orders[0].Order) != 5 {
		t.Fatalf("export has %d prompts and %d order entries, want 5", len(body.Prompts), len(body.Orders[0].Order))
	}
	want := []string{"worldInfoBefore", "chatHistory", "enhanceDefinitions", "nsfw", list.Fragments[5].ID.String()}
	for i, prompt := range body.Prompts {
		if prompt.Identifier != want[i] || body.Orders[0].Order[i].Identifier != want[i] {
			t.Errorf("native prompt identifier = %q", prompt.Identifier)
		}
		if prompt.Marker != (i < 2) || prompt.SystemPrompt == nil || *prompt.SystemPrompt != (i < 4) {
			t.Errorf("wrong prompt flags for %q", prompt.Identifier)
		}
	}
	if !body.Orders[0].Order[1].Enabled {
		t.Error("the duplicate history marker disabled the active history")
	}
}

func TestSillyTavernPromptOrderIsRead(t *testing.T) {
	t.Parallel()
	parsed := parse(t, sillyTavernPreset)
	if parsed.Format != SillyTavernID {
		t.Fatalf("parsed format = %q", parsed.Format)
	}
	list := promptList(t, parsed.Parts)
	if len(list.Fragments) != 4 {
		t.Fatalf("read %d fragments, want 4", len(list.Fragments))
	}
	names := make([]string, 0, len(list.Fragments))
	for _, fragment := range list.Fragments {
		names = append(names, fragment.Name)
	}
	want := []string{"Author note", "| Prompt", "Chat History", "Not in the order"}
	if !slices.Equal(names, want) {
		t.Errorf("fragments came out as %v, want %v", names, want)
	}
	if list.Fragments[0].Enabled {
		t.Error("a fragment the order switches off came out switched on")
	}
	if !list.Fragments[1].Enabled || !list.Fragments[2].Enabled {
		t.Error("a fragment the order switches on came out switched off")
	}
	if list.Fragments[3].Enabled {
		t.Error("a fragment the order never names came out switched on")
	}
	if note := list.Fragments[0]; note.Placement != part.InHistory ||
		note.Depth == nil || *note.Depth != 2 {
		t.Errorf("the note = %+v, want it placed in the history at a depth", note)
	}
	if marker := list.Fragments[2]; marker.Marker != "chatHistory" {
		t.Errorf("marker = %q, want what the file holds a place for", marker.Marker)
	}

	body := preservedPayload(t, parsed.Remainder, format.OwnerWork, sillyTavernNamespace)
	var others []map[string]any
	if err := json.Unmarshal(body["prompt_order"], &others); err != nil {
		t.Fatalf("read the preserved order: %v", err)
	}
	if len(others) != 1 || others[0]["character_id"] != float64(100000) {
		t.Errorf("preserved orders = %+v, want the one this app does not read", others)
	}
	if _, held := body["topP"]; !held {
		t.Error("a name belonging to the other preset format was read rather than preserved")
	}
}

func TestUnlistedPromptStaysOutOfOrder(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name string
		on   bool
		want []string
	}{
		{"left alone", false, []string{"note", "main", "chatHistory"}},
		{"switched on", true, []string{"note", "main", "chatHistory", "unsent"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			parsed := parse(t, sillyTavernPreset)
			promptList(t, parsed.Parts).Fragments[3].Enabled = test.on
			written := write(t, SillyTavernModule{}, parsed)
			var body struct {
				Orders []struct {
					Character int `json:"character_id"`
					Order     []struct{ Identifier string }
				} `json:"prompt_order"`
			}
			if err := json.Unmarshal(written.Body, &body); err != nil {
				t.Fatal(err)
			}
			var listed []string
			for _, line := range body.Orders[len(body.Orders)-1].Order {
				listed = append(listed, line.Identifier)
			}
			if !slices.Equal(listed, test.want) {
				t.Errorf("the order lists %v, want %v", listed, test.want)
			}
			if !bytes.Contains(written.Body, []byte("Left out.")) {
				t.Error("the unlisted prompt was lost")
			}
		})
	}
}
