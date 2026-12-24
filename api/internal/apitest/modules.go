package apitest

import (
	"context"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
)

type MatchesFirstPayload struct{}

func (MatchesFirstPayload) Match(file format.Inspection) (format.Match, bool) {
	if len(file.Payloads) == 0 {
		return format.Match{}, false
	}
	return format.CompatibilityMatch(file.Payloads[0]), true
}

type RecognizedModule struct {
	MatchesFirstPayload
	Parsed format.Parsed
}

func (RecognizedModule) ID() string { return "recognized" }
func (RecognizedModule) Declaration() format.Declaration {
	return ReaderDeclaration("recognized", "character")
}
func (module RecognizedModule) Parse(context.Context, format.Inspection, format.Match) (format.Parsed, error) {
	return module.Parsed, nil
}

type ReplacingModule struct {
	MatchesFirstPayload
	Parsed *format.Parsed
}
