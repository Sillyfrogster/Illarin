package blog

import (
	"fmt"
	"regexp"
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

func bodyPictures(body string) []uuid.UUID {
	var found []uuid.UUID
	for _, match := range bodyPicture.FindAllStringSubmatch(body, -1) {
		if id, err := uuid.Parse(match[1]); err == nil {
			found = append(found, id)
		}
	}
	return found
}
