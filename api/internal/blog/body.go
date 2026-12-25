package blog

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

const bodyLimit = 200000

var bodyPicture = regexp.MustCompile(`\]\(media:([0-9a-fA-F-]{36})`)

// checkBody keeps a post's Markdown exactly as it was written, and refuses only what can't be stored
func checkBody(body string) error {
	if !utf8.ValidString(body) || strings.ContainsRune(body, 0) {
		return FieldError{Field: "body", Message: "This post has characters that can't be saved."}
	}
	if utf8.RuneCountInString(body) > bodyLimit {
		return FieldError{
			Field:   "body",
			Message: fmt.Sprintf("Keep the post under %d characters.", bodyLimit),
		}
	}
	return nil
}

// a work is shown in a post by its address alone on a line
var bodyWork = regexp.MustCompile(`(?m)^[ \t]*https?://[^\s/]+/a/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})[^\s]*[ \t]*$`)

const summaryWorks = 4

// bodyWorks names the first few works a post shows
func bodyWorks(body string) []uuid.UUID {
	found := []uuid.UUID{}
	for _, match := range bodyWork.FindAllStringSubmatch(body, -1) {
		id, err := uuid.Parse(match[1])
		if err != nil || slices.Contains(found, id) {
			continue
		}
		if found = append(found, id); len(found) == summaryWorks {
			break
		}
	}
	return found
}

func bodyPictures(body string) []uuid.UUID {
	var found []uuid.UUID
	for _, match := range bodyPicture.FindAllStringSubmatch(body, -1) {
		if id, err := uuid.Parse(match[1]); err == nil {
			found = append(found, id)
		}
	}
	return found
}
