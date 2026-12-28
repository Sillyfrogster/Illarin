package lorebook

import (
	"context"
	"encoding/json"
	"reflect"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
)

const lumiverseBook = `{"version":1,"type":"lumiverse_world_book","name":"The library","description":"Shelves.",
	"metadata":{"source":"import"},"exported_at":1766500000,"entries":[
	{"uid":"4994ab84","key":["tower"],"keysecondary":[],"comment":"Bell tower","content":"It rings.",
		"folder":"Places","tags":["bells"],"position":4,"depth":2,"role":"user","order_value":90,
		"selective":false,"constant":false,"disabled":true,"probability":80}]}`

func exportOf(parsed format.Parsed) format.ExportWork {
	return format.ExportWork{
		Type: Type, Header: parsed.Header, Parts: parsed.Parts, Preserved: parsed.Remainder,
	}
}

func TestLumiverseBookComesBack(t *testing.T) {
	t.Parallel()
	parsed := parse(t, lumiverseBook)
	if parsed.Format != LumiverseID {
		t.Fatalf("read as %q, want Lumiverse's own format", parsed.Format)
	}
	written, err := Lumiverse.Write(context.Background(), exportOf(parsed))
	if err != nil {
		t.Fatalf("write: %v", err)
	}
	var got, want any
	_ = json.Unmarshal(written.Body, &got)
	_ = json.Unmarshal([]byte(lumiverseBook), &want)
	if !reflect.DeepEqual(got, want) {
		t.Errorf("wrote %s, want the book unchanged", written.Body)
	}
}

func TestEntryNameIsKept(t *testing.T) {
	t.Parallel()
	for _, names := range []string{`"comment":"Tower","name":"Tower"`, `"comment":"","name":"Tower"`} {
		parsed := parse(t, `{"entries":{"0":{"uid":0,"key":["a"],"content":"x",`+names+`}}}`)
		if name := onlyEntryTable(t, parsed.Parts).Entries[0].Name; name != "Tower" {
			t.Errorf("%s: read the name %q", names, name)
		}
		written, err := SillyTavern.Write(context.Background(), exportOf(parsed))
		if err != nil {
			t.Fatalf("write: %v", err)
		}
		for _, field := range []string{`"comment":"Tower"`, `"name":"Tower"`} {
			if !strings.Contains(string(written.Body), field) {
				t.Errorf("%s: wrote %s, want %s", names, written.Body, field)
			}
		}
	}
}

func TestEditReachesBothPlaces(t *testing.T) {
	t.Parallel()
	parsed := parse(t, `{"entries":[{"keys":["a"],"content":"x","comment":"Old","position":"before_char",
		"case_sensitive":false,"extensions":{"position":0,"case_sensitive":false}}]}`)
	table := onlyEntryTable(t, parsed.Parts)
	table.Entries[0].Name, table.Entries[0].Position = "New", part.AfterCharacter
	table.Entries[0].CaseSensitive = true
	parsed.Parts[0].Content = table

	written, err := Plain.Write(context.Background(), exportOf(parsed))
	if err != nil {
		t.Fatalf("write: %v", err)
	}
	var file struct {
		Entries []struct {
			Name, Comment, Position string
			CaseSensitive           bool `json:"case_sensitive"`
			Extensions              struct {
				Position      int
				CaseSensitive bool `json:"case_sensitive"`
			}
		}
	}
	if err := json.Unmarshal(written.Body, &file); err != nil {
		t.Fatalf("read: %v", err)
	}
	entry := file.Entries[0]
	if entry.Name != "New" || entry.Comment != "New" {
		t.Errorf("name %q and comment %q, want the edit in both", entry.Name, entry.Comment)
	}
	if entry.Position != "after_char" || entry.Extensions.Position != 1 {
		t.Errorf("position %q and %d, want the edit in both", entry.Position, entry.Extensions.Position)
	}
	if !entry.CaseSensitive || !entry.Extensions.CaseSensitive {
		t.Error("the case switch was not written to both places")
	}
}

func TestLumiverseGetsBarePatterns(t *testing.T) {
	t.Parallel()
	for keys, want := range map[string]string{
		`["/bell\\/tower/i","/ring(s|ing)/gi"]`: `["bell\\/tower","ring(s|ing)"] true false`,
		`["/Bell/"]`:                            `["Bell"] true true`,
		`["/bell/i","tower"]`:                   `["/bell/i","tower"]  `,
		`["/bell/i","/Tower/"]`:                 `["/bell/i","/Tower/"]  `,
		`["/bell/s"]`:                           `["/bell/s"]  `,
	} {
		parsed := parse(t, `{"entries":{"0":{"uid":0,"key":`+keys+`,"content":"x","caseSensitive":false}}}`)
		written, err := Lumiverse.Write(t.Context(), exportOf(parsed))
		if err != nil {
			t.Fatalf("write: %v", err)
		}
		var file struct {
			Entries []map[string]json.RawMessage
		}
		if err := json.Unmarshal(written.Body, &file); err != nil || len(file.Entries) != 1 {
			t.Fatalf("wrote %s: %v", written.Body, err)
		}
		entry := file.Entries[0]
		if got := string(entry["key"]) + " " + string(entry["use_regex"]) + " " + string(entry["case_sensitive"]); got != want {
			t.Errorf("%s: wrote %s, want %s", keys, got, want)
		}
	}
}
