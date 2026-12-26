package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"regexp"
	"strings"
	"unicode"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func movePosts(ctx context.Context, pool *pgxpool.Pool) (int, error) {
	moved := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, table := range []string{"posts", "post_revisions"} {
			rows, err := tx.Query(ctx, `select id, body from `+table+` where body like '{%' order by id`)
			if err != nil {
				return fmt.Errorf("read the posts: %w", err)
			}
			type held struct {
				ID   uuid.UUID
				Body string
			}
			all, err := pgx.CollectRows(rows, pgx.RowToStructByPos[held])
			if err != nil {
				return fmt.Errorf("read the posts: %w", err)
			}
			for at, one := range all {
				body, old, err := postMarkdown(one.Body)
				if err != nil {
					return fmt.Errorf("%d of %d in %s: %w", at+1, len(all), table, err)
				}
				if !old {
					continue
				}
				if _, err := tx.Exec(ctx, `update `+table+` set body = $2 where id = $1`, one.ID, body); err != nil {
					return fmt.Errorf("save a post: %w", err)
				}
				moved++
			}
		}
		return nil
	})
	return moved, err
}

type postNode struct {
	Type     string     `json:"type"`
	Content  []postNode `json:"content"`
	Text     string     `json:"text"`
	Marks    []postMark `json:"marks"`
	Level    int        `json:"level"`
	Anchor   string     `json:"anchor"`
	Kind     string     `json:"kind"`
	Done     bool       `json:"done"`
	Heading  bool       `json:"heading"`
	Language string     `json:"language"`
	Source   string     `json:"source"`
	MediaID  string     `json:"mediaId"`
	Alt      string     `json:"alt"`
	Caption  string     `json:"caption"`
}

type postMark struct {
	Type string `json:"type"`
	Href string `json:"href"`
}

// postMarkdown answers false for a body that is Markdown already
func postMarkdown(body string) (string, bool, error) {
	var keys map[string]json.RawMessage
	if json.Unmarshal([]byte(body), &keys) != nil || keys["version"] == nil || keys["content"] == nil {
		return "", false, nil
	}
	var post struct {
		Version int        `json:"version"`
		Content []postNode `json:"content"`
	}
	strict := json.NewDecoder(bytes.NewReader([]byte(body)))
	strict.DisallowUnknownFields()
	if strict.Decode(&post) != nil {
		return "", true, errors.New("it holds something the old format didn't have")
	}
	written, err := postBlocks(post.Content)
	if err != nil {
		return "", true, err
	}
	if !keepsWords(post.Content, written) {
		return "", true, errors.New("some of its words would be lost")
	}
	return written, true, nil
}

var writtenAsNumber = regexp.MustCompile(`&(?:#\d+|lt);`)

// keepsWords ignores punctuation, which Markdown escapes
func keepsWords(nodes []postNode, written string) bool {
	letters := func(text string) string {
		text = writtenAsNumber.ReplaceAllStringFunc(text, html.UnescapeString)
		return strings.Map(func(r rune) rune {
			if unicode.IsLetter(r) || unicode.IsNumber(r) {
				return r
			}
			return -1
		}, text)
	}
	rest, found := letters(written), true
	var walk func(nodes []postNode)
	walk = func(nodes []postNode) {
		for _, node := range nodes {
			for _, words := range []string{node.Text, node.Source, node.Alt, node.MediaID, node.Caption} {
				var held bool
				_, rest, held = strings.Cut(rest, letters(words))
				found = found && held
			}
			walk(node.Content)
		}
	}
	walk(nodes)
	return found
}

// postBlocks changes the marker of a list right after another, since Markdown would join the two
func postBlocks(nodes []postNode) (string, error) {
	blocks := []string{}
	before, other := "", false
	for _, node := range nodes {
		other = isList(node.Type) && isList(before) && !other
		written, err := postBlock(node, other)
		if err != nil {
			return "", err
		}
		if written == "" {
			continue
		}
		blocks, before = append(blocks, written), node.Type
	}
	return strings.Join(blocks, "\n\n"), nil
}

func isList(kind string) bool {
	return kind == "bulletList" || kind == "orderedList" || kind == "taskList"
}

func postBlock(node postNode, otherMarker bool) (string, error) {
	switch node.Type {
	case "paragraph":
		words, err := postLine(node.Content, false)
		return blockStart.ReplaceAllString(words, `$1\$2`), err
	case "heading":
		words, err := postLine(node.Content, false)
		return strings.Repeat("#", node.Level) + " " + closingHashes.ReplaceAllString(words, `$1\$2`), err
	case "bulletList", "orderedList", "taskList":
		return postList(node, otherMarker)
	case "quote":
		words, err := postBlocks(node.Content)
		return "> " + strings.ReplaceAll(words, "\n", "\n> "), err
	case "callout":
		words, err := postBlocks(node.Content)
		return "!!! " + node.Kind + "\n    " + strings.ReplaceAll(words, "\n", "\n    "), err
	case "codeBlock":
		fence := "```"
		for strings.Contains(node.Source, fence) {
			fence += "`"
		}
		language := node.Language
		if language == "plain" {
			language = ""
		}
		return fence + language + "\n" + node.Source + "\n" + fence, nil
	case "table":
		return postTable(node)
	case "image", "galleryImage":
		return postPicture(node), nil
	case "gallery":
		pictures := make([]string, len(node.Content))
		for i, one := range node.Content {
			pictures[i] = postPicture(one)
		}
		return strings.Join(pictures, " "), nil
	case "divider":
		return "---", nil
	}
	return "", errors.New("it holds a block the old format didn't have")
}

func postList(list postNode, otherMarker bool) (string, error) {
	items := make([]string, len(list.Content))
	for i, item := range list.Content {
		marker := "- "
		if otherMarker {
			marker = "* "
		}
		if list.Type == "orderedList" {
			marker = fmt.Sprintf("%d. ", i+1)
			if otherMarker {
				marker = fmt.Sprintf("%d) ", i+1)
			}
		}
		words, err := postBlocks(item.Content)
		if err != nil {
			return "", err
		}
		indent := "\n" + strings.Repeat(" ", len(marker))
		if list.Type == "taskList" {
			marker += map[bool]string{true: "[x] ", false: "[ ] "}[item.Done]
		}
		items[i] = marker + strings.ReplaceAll(words, "\n", indent)
	}
	return strings.Join(items, "\n"), nil
}

// postTable leaves the first line empty when no row is a heading, which the page reads as none
func postTable(table postNode) (string, error) {
	var lines []string
	line := func(cells []string) { lines = append(lines, "| "+strings.Join(cells, " | ")+" |") }
	for down, row := range table.Content {
		headings := 0
		for _, cell := range row.Content {
			if cell.Heading {
				headings++
			}
		}
		headed := down == 0 && headings == len(row.Content)
		cells := make([]string, len(row.Content))
		for i, cell := range row.Content {
			paragraphs := make([]string, len(cell.Content))
			for at, one := range cell.Content {
				spans := one.Content
				if cell.Heading && !headed {
					spans = bolded(spans)
				}
				var err error
				if paragraphs[at], err = postLine(spans, true); err != nil {
					return "", err
				}
			}
			cells[i] = strings.Join(paragraphs, ` \n `)
		}
		if down == 0 {
			if !headed {
				line(make([]string, len(cells)))
			}
			rule := strings.Split(strings.Repeat("---,", len(cells)-1)+"---", ",")
			if headed {
				line(cells)
			}
			line(rule)
			if headed {
				continue
			}
		}
		line(cells)
	}
	return strings.Join(lines, "\n"), nil
}

func bolded(spans []postNode) []postNode {
	bold := make([]postNode, len(spans))
	for i, span := range spans {
		span.Marks = append([]postMark{{Type: "bold"}}, span.Marks...)
		bold[i] = span
	}
	return bold
}

func postPicture(picture postNode) string {
	caption := ""
	if picture.Caption != "" {
		caption = ` "` + strings.ReplaceAll(escaped(picture.Caption, false), `"`, `\"`) + `"`
	}
	return "![" + escaped(picture.Alt, false) + "](media:" + picture.MediaID + caption + ")"
}
