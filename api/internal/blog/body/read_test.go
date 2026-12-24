package body_test

import (
	"strings"
	"testing"

	postbody "github.com/Sillyfrogster/Illarin/api/internal/blog/body"
)

func TestNestingStopsBeforeItCanBeUsedToExhaustAReader(t *testing.T) {
	t.Parallel()
	body := `{"type":"paragraph","content":[{"type":"text","text":"Deep"}]}`
	for range 12 {
		body = `{"type":"bulletList","content":[{"type":"listItem","content":[` + body + `]}]}`
	}
	_, err := postbody.Read([]byte(`{"version":1,"content":[` + body + `]}`))
	if err == nil {
		t.Fatal("a document nested twelve lists deep was accepted")
	}
	if !strings.Contains(err.Error(), "deeply") {
		t.Errorf("refusal = %v, want one about depth", err)
	}
}

func TestADocumentWithTooManyBlocksIsRefused(t *testing.T) {
	t.Parallel()
	paragraph := `{"type":"paragraph","content":[{"type":"text","text":"x"}]}`
	body := strings.Repeat(paragraph+",", 2000) + paragraph
	_, err := postbody.Read([]byte(`{"version":1,"content":[` + body + `]}`))
	if err == nil {
		t.Fatal("a document of four thousand nodes was accepted")
	}
	if !strings.Contains(err.Error(), "too many blocks") {
		t.Errorf("refusal = %v, want one about size", err)
	}
}

func TestATableIsBoundedInBothDirections(t *testing.T) {
	t.Parallel()
	cells := func(count int) string {
		one := `{"type":"tableCell","content":[{"type":"paragraph","content":[]}]}`
		return `{"type":"tableRow","content":[` + strings.Repeat(one+",", count-1) + one + `]}`
	}
	wide := `{"version":2,"content":[{"type":"table","content":[` + cells(11) + `]}]}`
	if _, err := postbody.Read([]byte(wide)); err == nil {
		t.Error("a table eleven columns wide was accepted")
	}
	tall := `{"version":2,"content":[{"type":"table","content":[` +
		strings.Repeat(cells(1)+",", 60) + cells(1) + `]}]}`
	if _, err := postbody.Read([]byte(tall)); err == nil {
		t.Error("a table sixty-one rows deep was accepted")
	}
}
