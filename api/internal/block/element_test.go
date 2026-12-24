package block

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestContentFromANewerBuildIsRefusedRatherThanRead(t *testing.T) {
	t.Parallel()
	stored := `{"id":"` + uuid.New().String() + `","type":"prose","slot":"top",` +
		`"version":99,"options":{},"content":{"text":"From the future."}}`

	var element Element
	err := json.Unmarshal([]byte(stored), &element)
	if err == nil {
		t.Fatalf("content at an unknown schema version was read as if it were current")
	}
	if !strings.Contains(err.Error(), "99") {
		t.Errorf("refusal = %q, want it to name the version it found", err)
	}
}

func TestAReaderUpgradesContentWrittenAtAnOlderVersion(t *testing.T) {
	t.Parallel()
	versioned := schema{
		upgrade: []func(json.RawMessage) (json.RawMessage, error){
			func(old json.RawMessage) (json.RawMessage, error) {
				var text string
				if err := json.Unmarshal(old, &text); err != nil {
					return nil, err
				}
				return json.Marshal(Prose{Text: text})
			},
		},
		empty:  func() Content { return Prose{} },
		decode: decodeAs[Prose],
	}

	if versioned.version() != 2 {
		t.Fatalf("current version = %d, want one past the last upgrade", versioned.version())
	}

	content, err := versioned.read(1, json.RawMessage(`"An older shape."`))
	if err != nil {
		t.Fatalf("read version 1: %v", err)
	}
	if content.(Prose).Text != "An older shape." {
		t.Errorf("upgraded content = %+v, want the text carried forward", content)
	}

	current, err := versioned.read(2, json.RawMessage(`{"text":"The current shape."}`))
	if err != nil {
		t.Fatalf("read version 2: %v", err)
	}
	if current.(Prose).Text != "The current shape." {
		t.Errorf("current content = %+v, want it read without an upgrade", current)
	}
}

func TestALinkListRefusesAnAddressThatIsNotAWebLink(t *testing.T) {
	t.Parallel()
	_, err := DecodeContent(TypeLinkList, []byte(
		`{"links":[{"label":"Tap me","url":"javascript:alert(1)"}]}`,
	))
	if err == nil {
		t.Fatalf("a script address was saved as a link")
	}
	if !strings.Contains(err.Error(), "http") {
		t.Errorf("refusal = %q, want it to name what a link may start with", err)
	}

	content, err := DecodeContent(TypeLinkList, []byte(
		`{"links":[{"label":"The lorebook","url":"https://illarin.com/a/1","note":"Read it first"}]}`,
	))
	if err != nil {
		t.Fatalf("read a web link: %v", err)
	}
	if got := content.(LinkList).Links[0].Note; got != "Read it first" {
		t.Errorf("note = %q, want what was sent", got)
	}
}
