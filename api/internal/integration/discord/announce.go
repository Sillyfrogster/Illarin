package discord

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

const Stripe = 0xE2E2DD

const (
	TitleLimit       = 256
	DescriptionLimit = 4096
	FieldLimit       = 1024
	EmbedLimit       = 6000
)

const UpdateHeading = "Update"

const Site = "Illarin"

type Announcement struct {
	Title   string
	Summary string
	URL     string
	Update  string
	At      time.Time
}

func (a Announcement) Body() ([]byte, error) {
	body, err := json.Marshal(message{
		Embeds:   []embed{a.embed()},
		Mentions: mentions{Parse: []string{}, Roles: []string{}, Users: []string{}},
	})
	if err != nil {
		return nil, fmt.Errorf("write the Discord announcement: %w", err)
	}
	return body, nil
}

func (a Announcement) embed() embed {
	shown := embed{
		Title:       cut(a.Title, TitleLimit),
		Description: cut(a.Summary, DescriptionLimit),
		URL:         a.URL,
		Color:       Stripe,
		Timestamp:   a.At.UTC().Format(time.RFC3339),
		Fields:      []field{},
		Footer:      footer{Text: Site},
	}
	if a.Update != "" {
		shown.Fields = append(shown.Fields, field{
			Name: UpdateHeading, Value: cut(a.Update, FieldLimit), Inline: true,
		})
	}
	used := textLength(shown.Title) + textLength(shown.Footer.Text)
	for _, field := range shown.Fields {
		used += textLength(field.Name) + textLength(field.Value)
	}
	shown.Description = cut(shown.Description, max(0, EmbedLimit-used))
	return shown
}

func cut(said string, limit int) string {
	if textLength(said) <= limit {
		return said
	}
	if limit <= 0 {
		return ""
	}
	used := 0
	for index, one := range said {
		size := 1
		if one > 0xffff {
			size = 2
		}
		if used+size > limit-1 {
			return strings.TrimRight(said[:index], " ") + "…"
		}
		used += size
	}
	return said
}

func textLength(said string) int {
	length := 0
	for _, one := range said {
		length++
		if one > 0xffff {
			length++
		}
	}
	return length
}

type message struct {
	Content  string   `json:"content,omitempty"`
	Embeds   []embed  `json:"embeds"`
	Mentions mentions `json:"allowed_mentions"`
}

type mentions struct {
	Parse []string `json:"parse"`
	Roles []string `json:"roles"`
	Users []string `json:"users"`
}

type embed struct {
	Title       string  `json:"title"`
	Description string  `json:"description"`
	URL         string  `json:"url"`
	Color       int     `json:"color"`
	Timestamp   string  `json:"timestamp"`
	Fields      []field `json:"fields"`
	Footer      footer  `json:"footer"`
}

type field struct {
	Name   string `json:"name"`
	Value  string `json:"value"`
	Inline bool   `json:"inline"`
}

type footer struct {
	Text string `json:"text"`
}
