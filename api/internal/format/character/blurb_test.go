package character

import "testing"

func TestBlurbIsPlainText(t *testing.T) {
	t.Parallel()
	for notes, want := range map[string]string{
		"A quiet librarian.\nShe counts.":                                 "A quiet librarian. She counts.",
		"# Selene\n\n![art](https://example.com/a.png)\n\nBest **slow**.": "Best slow.",
		"<style>p{color:red}</style><div><b>Rain</b> &amp; tea</div>":     "Rain & tea",
		"<div>\n\n    <p>Rain falls</p>\n\n</div>":                        "Rain falls",
		"She waits for <user>.\n---\nMore":                                "She waits for {{user}}.",
		"# Only a title":                                                  "",
	} {
		if got := firstParagraph(notes); got != want {
			t.Errorf("firstParagraph(%q) = %q, want %q", notes, got, want)
		}
	}
}
