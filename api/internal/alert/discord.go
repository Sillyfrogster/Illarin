package alert

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	stripe           = 0xE2E2DD
	titleLimit       = 256
	descriptionLimit = 4096
)

var webhook = regexp.MustCompile(`^https://discord\.com/api/webhooks/[0-9]{17,20}/[A-Za-z0-9_-]{16,120}$`)

type message struct {
	Embeds   []embed  `json:"embeds"`
	Mentions mentions `json:"allowed_mentions"`
}

type embed struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	URL         string `json:"url"`
	Color       int    `json:"color"`
	Timestamp   string `json:"timestamp"`
	Footer      footer `json:"footer"`
}

type footer struct {
	Text string `json:"text"`
}

// an empty list stops Discord from reading a mention out of the words
type mentions struct {
	Parse []string `json:"parse"`
}

func discordBody(one Alert, link string, at time.Time) ([]byte, error) {
	return json.Marshal(message{
		Embeds: []embed{{
			Title:       cut(one.Title, titleLimit),
			Description: cut(one.Line, descriptionLimit),
			URL:         link,
			Color:       stripe,
			Timestamp:   at.UTC().Format(time.RFC3339),
			Footer:      footer{Text: "Illarin"},
		}},
		Mentions: mentions{Parse: []string{}},
	})
}

func cut(said string, limit int) string {
	if utf8.RuneCountInString(said) <= limit {
		return said
	}
	return strings.TrimRight(string([]rune(said)[:limit-1]), " ") + "…"
}

func postToDiscord(ctx context.Context, client *http.Client, address string, body []byte) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, address, bytes.NewReader(body))
	if err != nil {
		return ErrNotTaken
	}
	request.Header.Set("Content-Type", "application/json")
	answer, err := client.Do(request)
	if err != nil {
		return ErrNotTaken
	}
	defer answer.Body.Close()
	io.Copy(io.Discard, io.LimitReader(answer.Body, 64<<10))
	if answer.StatusCode < 200 || answer.StatusCode >= 300 {
		return ErrNotTaken
	}
	return nil
}
