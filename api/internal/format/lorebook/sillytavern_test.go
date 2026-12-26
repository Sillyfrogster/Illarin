package lorebook

import (
	"context"
	"encoding/json"
	"slices"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const worldInfo = `{
	"entries": {
		"0": {
			"uid": 0,
			"key": ["Timeline", "2167"],
			"keysecondary": ["Eridu"],
			"comment": "Story Timeline",
			"content": "It is widely believed the story takes place in 2167.",
			"constant": true,
			"selective": true,
			"order": 100,
			"position": 0,
			"disable": false,
			"excludeRecursion": true,
			"preventRecursion": false,
			"delayUntilRecursion": true,
			"probability": 100,
			"useProbability": true,
			"depth": 4
		},
		"1": {
			"uid": 1,
			"key": ["New Eridu"],
			"keysecondary": [],
			"comment": "The last city",
			"content": "The last city.",
			"constant": false,
			"selective": false,
			"caseSensitive": true,
			"order": 20,
			"position": 4,
			"disable": true
		}
	}
}`

func TestWorldInfoIsRead(t *testing.T) {
	t.Parallel()
	table := onlyEntryTable(t, parse(t, worldInfo).Parts)
	if len(table.Entries) != 2 {
		t.Fatalf("read %d entries, want two", len(table.Entries))
	}

	first := table.Entries[0]
	if !slices.Equal(first.Keys, []string{"Timeline", "2167"}) {
		t.Errorf("keys = %q, want the two the file carried", first.Keys)
	}
	if !slices.Equal(first.SecondaryKeys, []string{"Eridu"}) {
		t.Errorf("secondary keys = %q, want the one the file carried", first.SecondaryKeys)
	}
	if first.Name != "Story Timeline" {
		t.Errorf("name = %q, want the comment the file carried", first.Name)
	}
	if first.Text == "" {
		t.Error("the entry arrived with no text")
	}
	if !first.Constant || !first.Selective || first.Order != 100 {
		t.Errorf("entry = %+v, want its constant, selective and order kept", first)
	}
	if !first.Recursion.Exclude || first.Recursion.Prevent || !first.Recursion.DelayUntil {
		t.Errorf("recursion = %+v, want what the file said", first.Recursion)
	}
	if !table.Entries[1].CaseSensitive {
		t.Error("case sensitivity did not arrive")
	}
}

func TestDisabledWorldInfoStaysOff(t *testing.T) {
	t.Parallel()
	table := onlyEntryTable(t, parse(t, worldInfo).Parts)
	if !table.Entries[0].Enabled {
		t.Error("an entry the file did not disable came back switched off")
	}
	if table.Entries[1].Enabled {
		t.Error("an entry the file disabled came back switched on")
	}

	table = onlyEntryTable(t, parse(t, `{"entries":{"0":{"key":["a"],"content":"x"}}}`).Parts)
	if !table.Entries[0].Enabled {
		t.Error("an entry that says nothing about being disabled came back switched off")
	}
}

func TestUnknownPlacementIsKept(t *testing.T) {
	t.Parallel()
	parsed := parse(t, worldInfo)
	table := onlyEntryTable(t, parsed.Parts)

	if table.Entries[0].Position != part.BeforeCharacter {
		t.Errorf("position = %q, want before the character", table.Entries[0].Position)
	}
	if table.Entries[1].Position != "" {
		t.Errorf("position = %q, want it left unset", table.Entries[1].Position)
	}

	kept := entryLeftovers(t, parsed, table.Entries[1].ID)
	if string(kept["position"]) != "4" {
		t.Errorf("preserved position = %s, want the 4 the file wrote", kept["position"])
	}
}

func TestUnreadWorldInfoIsKept(t *testing.T) {
	t.Parallel()
	parsed := parse(t, worldInfo)
	table := onlyEntryTable(t, parsed.Parts)

	kept := entryLeftovers(t, parsed, table.Entries[0].ID)
	for _, name := range []string{"uid", "probability", "useProbability", "depth"} {
		if _, held := kept[name]; !held {
			t.Errorf("%s was not preserved: %v", name, kept)
		}
	}
	for _, consumed := range []string{"key", "comment", "content", "disable"} {
		if _, held := kept[consumed]; held {
			t.Errorf("%s became content and was preserved as well", consumed)
		}
	}
}

func TestWorldInfoSurvivesRoundTrip(t *testing.T) {
	t.Parallel()
	parsed := parse(t, worldInfo)
	table := onlyEntryTable(t, parsed.Parts)

	artifact, err := SillyTavern.Write(context.Background(), format.ExportWork{
		Type: Type,
		Parts: []part.Part{{
			Role: part.RoleLorebookEntries, Type: part.TypeEntryTable, Content: table,
		}},
		Preserved: parsed.Remainder,
	})
	if err != nil {
		t.Fatalf("write the world info file: %v", err)
	}

	var written struct {
		Entries map[string]map[string]json.RawMessage `json:"entries"`
	}
	if err := json.Unmarshal(artifact.Body, &written); err != nil {
		t.Fatalf("read the written file: %v", err)
	}
	if len(written.Entries) != 2 {
		t.Fatalf("wrote %d entries, want two keyed entries", len(written.Entries))
	}

	first, held := written.Entries["0"]
	if !held {
		t.Fatalf("entries are keyed %v, want them keyed by position", written.Entries)
	}
	var keys []string
	if err := json.Unmarshal(first["key"], &keys); err != nil {
		t.Fatalf("read the written keys: %v", err)
	}
	if !slices.Equal(keys, []string{"Timeline", "2167"}) {
		t.Errorf("written keys = %q, want the ones that came in", keys)
	}
	if string(first["comment"]) != `"Story Timeline"` {
		t.Errorf("written comment = %s, want the name that came in", first["comment"])
	}
	if string(first["disable"]) != "false" {
		t.Errorf("written disable = %s, want the switch back the way round it arrived",
			first["disable"])
	}
	if string(first["uid"]) != "0" {
		t.Errorf("written uid = %s, want the one preservation kept", first["uid"])
	}
	if string(written.Entries["1"]["position"]) != "4" {
		t.Errorf("written position = %s, want the placement preservation kept",
			written.Entries["1"]["position"])
	}
	if string(written.Entries["1"]["disable"]) != "true" {
		t.Errorf("written disable = %s, want the disabled entry still disabled",
			written.Entries["1"]["disable"])
	}
}

func entryLeftovers(
	t *testing.T,
	parsed format.Parsed,
	entry uuid.UUID,
) map[string]json.RawMessage {
	t.Helper()
	for _, row := range parsed.Remainder {
		if row.Owner == format.OwnerItem && row.OwnerID == entry {
			var payload map[string]json.RawMessage
			if err := json.Unmarshal(row.Payload, &payload); err != nil {
				t.Fatalf("read the preserved entry: %v", err)
			}
			return payload
		}
	}
	t.Fatalf("nothing was preserved for entry %s", entry)
	return nil
}

func TestEveryBookGetsMatchingUIDs(t *testing.T) {
	t.Parallel()
	for name, body := range map[string]string{
		"a book with a gap": `{"entries":{"0":{"uid":0,"key":["a"],"content":"x"},"7":{"uid":7,"key":["b"],"content":"y"}}}`,
		"a plain book":      twoEntries,
		"Lumiverse's own":   lumiverseBook,
	} {
		for key, entry := range tavernEntries(t, parse(t, body)) {
			if string(entry["uid"]) != key {
				t.Errorf("%s: entry %s has uid %s", name, key, entry["uid"])
			}
		}
	}
}

func TestLumiverseBookFitsSillyTavern(t *testing.T) {
	t.Parallel()
	entry := tavernEntries(t, parse(t, lumiverseBook))["0"]
	for name, want := range map[string]string{
		"key": `["tower"]`, "comment": `"Bell tower"`, "order": "90", "position": "4",
		"depth": "2", "role": "1", "disable": "true", "probability": "80",
	} {
		if string(entry[name]) != want {
			t.Errorf("%s = %s, want %s", name, entry[name], want)
		}
	}
}

func tavernEntries(t *testing.T, parsed format.Parsed) map[string]map[string]json.RawMessage {
	t.Helper()
	written, err := SillyTavern.Write(context.Background(), exportOf(parsed))
	if err != nil {
		t.Fatalf("write: %v", err)
	}
	var file struct {
		Entries map[string]map[string]json.RawMessage `json:"entries"`
	}
	if err := json.Unmarshal(written.Body, &file); err != nil || len(file.Entries) == 0 {
		t.Fatalf("read the written entries: %v", err)
	}
	return file.Entries
}
