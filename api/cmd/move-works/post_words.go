package main

import (
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// blockStart is what would turn the start of a paragraph into a list, heading, quote or callout
var blockStart = regexp.MustCompile(`^(\d{0,9})(#{1,6}(?:\s|$)|[-+](?:\s|$)|>|=+\s*$|-{2,}|!!!|!;|[.)](?:\s|$))`)

var closingHashes = regexp.MustCompile(`(^| )(#+)$`)

// a bare address takes in every mark up to the next space, so its colon is written as a number
var addressAtEnd = regexp.MustCompile(`(https?):(//\S*)$`)
var addressEscaped = regexp.MustCompile(`(https?):(//[^\s\\]*?(?:\\|&lt;))`)

var entity = regexp.MustCompile(`^&#?\w+;`)

type postSpan struct {
	text  string
	code  bool
	marks []string
}

type postToken struct {
	text        string
	opens, ends bool
}

const linkMark = "link:"

// postLine writes code with \| in a table as plain words, since a table would split there
func postLine(nodes []postNode, inTable bool) (string, error) {
	spans, err := spansOf(nodes)
	if err != nil {
		return "", err
	}
	var tokens []postToken
	var open []string
	turnTo := func(marks []string, onlyClose bool) {
		keep := 0
		for keep < len(open) && slices.Contains(marks, open[keep]) {
			keep++
		}
		for len(open) > keep {
			mark := open[len(open)-1]
			open = open[:len(open)-1]
			if address, link := strings.CutPrefix(mark, linkMark); link {
				tokens = append(tokens, postToken{text: "](" + addressIn(address) + ")"})
				continue
			}
			tokens = append(tokens, postToken{text: mark, ends: true})
		}
		for _, mark := range marks {
			if onlyClose || slices.Contains(open, mark) {
				continue
			}
			open = append(open, mark)
			if strings.HasPrefix(mark, linkMark) {
				if last := len(tokens) - 1; last >= 0 && strings.HasSuffix(tokens[last].text, "!") {
					tokens[last].text = strings.TrimSuffix(tokens[last].text, "!") + `\!`
				}
				tokens = append(tokens, postToken{text: "["})
				continue
			}
			tokens = append(tokens, postToken{text: mark, opens: true})
		}
	}
	for i, span := range spans {
		turnTo(span.marks, blank(span))
		if span.code && !(inTable && strings.Contains(span.text, `\|`)) {
			tokens = append(tokens, postToken{text: codeIn(span.text, inTable)})
			continue
		}
		text := addressEscaped.ReplaceAllString(escaped(span.text, inTable), "$1&#58;$2")
		if i < len(spans)-1 || len(span.marks) > 0 {
			text = addressAtEnd.ReplaceAllString(text, "$1&#58;$2")
		}
		tokens = append(tokens, postToken{text: text})
	}
	turnTo(nil, true)
	return joined(tokens), nil
}

// spansOf moves spaces out of the marks around them, and joins neighbors that share their marks
func spansOf(nodes []postNode) ([]postSpan, error) {
	var spans []postSpan
	add := func(one postSpan) {
		if one.text == "" {
			return
		}
		if last := len(spans) - 1; last >= 0 && one.code == spans[last].code &&
			(blank(one) && blank(spans[last]) || slices.Equal(one.marks, spans[last].marks)) {
			spans[last].text += one.text
			return
		}
		spans = append(spans, one)
	}
	for _, node := range nodes {
		if node.Type != "text" {
			return nil, errors.New("a line holds something that isn't text")
		}
		text := strings.NewReplacer("\r", "", "\n", " ", "\t", " ").Replace(node.Text)
		marks, code, err := marksOf(node.Marks)
		if err != nil {
			return nil, err
		}
		if code {
			add(postSpan{text: text, code: true, marks: marks})
			continue
		}
		core := strings.TrimSpace(text)
		if core == "" {
			add(postSpan{text: text})
			continue
		}
		before, after, _ := strings.Cut(text, core)
		add(postSpan{text: before})
		add(postSpan{text: core, marks: marks})
		add(postSpan{text: after})
	}
	for len(spans) > 0 && blank(spans[0]) {
		spans = spans[1:]
	}
	for len(spans) > 0 && blank(spans[len(spans)-1]) {
		spans = spans[:len(spans)-1]
	}
	if last := len(spans) - 1; last >= 0 {
		if !spans[0].code {
			spans[0].text = strings.TrimLeft(spans[0].text, " ")
		}
		if !spans[last].code {
			spans[last].text = strings.TrimRight(spans[last].text, " ")
		}
	}
	for i := 1; i < len(spans)-1; i++ {
		if !blank(spans[i]) {
			continue
		}
		for _, mark := range spans[i-1].marks {
			if slices.Contains(spans[i+1].marks, mark) {
				spans[i].marks = append(spans[i].marks, mark)
			}
		}
	}
	return spans, nil
}

func blank(span postSpan) bool {
	return !span.code && strings.TrimSpace(span.text) == ""
}

func marksOf(marks []postMark) (found []string, code bool, err error) {
	for _, mark := range marks {
		switch mark.Type {
		case "link":
			found = append(found, linkMark+mark.Href)
		case "bold":
			found = append(found, "**")
		case "italic":
			found = append(found, "_")
		case "strike":
			found = append(found, "~~")
		case "code":
			code = true
		default:
			return nil, false, errors.New("it holds a mark the old format didn't have")
		}
	}
	slices.Sort(found)
	return slices.Compact(found), code, nil
}

// joined writes a letter as its number where it would stop the mark beside it from being read
func joined(tokens []postToken) string {
	for again := true; again; {
		again = false
		for i, one := range tokens {
			if i == 0 || i+1 == len(tokens) || !one.opens && !one.ends {
				continue
			}
			before, after := tokens[i-1].text, tokens[i+1].text
			last, size := utf8.DecodeLastRuneInString(before)
			next, nextSize := utf8.DecodeRuneInString(after)
			switch {
			case one.opens && isWord(last) && (one.text == "_" || !isWord(next)):
				before = before[:len(before)-size]
				if plain, cut := strings.CutSuffix(before, "_"); cut {
					before = strings.TrimSuffix(plain, `\`) + `\_`
				}
				tokens[i-1].text, again = before+fmt.Sprintf("&#%d;", last), true
			case one.ends && isWord(next) && (one.text == "_" || !isWord(last)):
				after = after[nextSize:]
				if strings.HasPrefix(after, "_") {
					after = `\` + after
				}
				tokens[i+1].text, again = fmt.Sprintf("&#%d;", next)+after, true
			}
		}
	}
	var line strings.Builder
	for _, one := range tokens {
		line.WriteString(one.text)
	}
	return line.String()
}

func isWord(r rune) bool {
	return !unicode.IsSpace(r) && !unicode.IsPunct(r) && !unicode.IsSymbol(r)
}

func escaped(text string, inTable bool) string {
	var out strings.Builder
	runes := []rune(text)
	at := func(i int) rune {
		if i < 0 || i >= len(runes) {
			return ' '
		}
		return runes[i]
	}
	for i, r := range runes {
		switch {
		case strings.ContainsRune("\\`*[]", r),
			r == '_' && !(isWord(at(i-1)) && isWord(at(i+1))),
			r == '~' && (i == 0 || i == len(runes)-1 || at(i-1) == '~' || at(i+1) == '~'),
			r == '&' && entity.MatchString(string(runes[i:])),
			r == '|' && inTable:
			out.WriteByte('\\')
			out.WriteRune(r)
		case r == '<' && (unicode.IsLetter(at(i+1)) || strings.ContainsRune("/!?", at(i+1))):
			out.WriteString("&lt;")
		default:
			out.WriteRune(r)
		}
	}
	return out.String()
}

func codeIn(text string, inTable bool) string {
	fence := "`"
	for strings.Contains(text, fence) {
		fence += "`"
	}
	if inTable {
		text = strings.ReplaceAll(text, "|", `\|`)
	}
	if strings.HasPrefix(text, "`") || strings.HasSuffix(text, "`") ||
		strings.HasPrefix(text, " ") && strings.HasSuffix(text, " ") && strings.TrimSpace(text) != "" {
		text = " " + text + " "
	}
	return fence + text + fence
}

func addressIn(address string) string {
	return strings.NewReplacer("(", `\(`, ")", `\)`, "<", "%3C", ">", "%3E", `\`, "%5C").Replace(address)
}
