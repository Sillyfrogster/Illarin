package character

import (
	"bytes"
	"regexp"
	"slices"
	"strings"
	"unicode"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/renderer/html"
	"golang.org/x/net/html/atom"

	page "golang.org/x/net/html"
)

// creators write notes in Markdown, HTML or both
var notes = goldmark.New(goldmark.WithRendererOptions(html.WithUnsafe()))

// Markdown reads indents as code and text above dashes as a heading
var margins = regexp.MustCompile(`(?m)^[ \t]*(-{3,}[ \t\r]*$)?`)

// HTML readers drop <user> and <char> as unknown tags
var placeholders = regexp.MustCompile(`(?i)<(user|char)>`)

var (
	paragraphs = []atom.Atom{
		atom.P, atom.Div, atom.Li, atom.Td, atom.Blockquote, atom.Center, atom.Section, atom.Details,
	}
	skipped = []atom.Atom{
		atom.H1, atom.H2, atom.H3, atom.H4, atom.H5, atom.H6, atom.Style, atom.Script, atom.Pre,
	}
)

func firstParagraph(text string) string {
	text = placeholders.ReplaceAllString(margins.ReplaceAllString(text, ""), "{{$1}}")
	var written bytes.Buffer
	if notes.Convert([]byte(text), &written) != nil {
		return ""
	}
	var words strings.Builder
	var inside atom.Atom
	reader := page.NewTokenizer(&written)
	for {
		kind := reader.Next()
		token := reader.Token()
		switch {
		case kind == page.ErrorToken:
			return strings.Join(strings.Fields(words.String()), " ")
		case inside != 0:
			if kind == page.EndTagToken && token.DataAtom == inside {
				inside = 0
			}
		case kind == page.TextToken:
			words.WriteString(token.Data)
		case kind == page.StartTagToken && slices.Contains(skipped, token.DataAtom):
			inside = token.DataAtom
		case token.DataAtom == atom.Br:
			words.WriteByte(' ')
		case slices.Contains(paragraphs, token.DataAtom):
			if strings.ContainsFunc(words.String(), unicode.IsLetter) {
				return strings.Join(strings.Fields(words.String()), " ")
			}
			words.Reset()
		}
	}
}
