package part

import (
	"encoding/json"
	"fmt"
	"slices"
)

// ServeParts writes what a work holds the way the API sends it, by role
func ServeParts(workType string, parts []Part) (map[string]WorkPart, error) {
	served := make(map[string]WorkPart, len(parts))
	for _, one := range parts {
		content, err := one.ContentJSON()
		if err != nil {
			return nil, err
		}
		defined, _ := definitionOf(workType, one.Role)
		sent := WorkPart{
			Content: content, FromFile: defined.FromFile, Hidden: one.Hidden,
			IsEmpty: one.Content == nil || one.Content.Empty(),
			Label:   one.Label(), Type: PartType(one.Type),
		}
		if one.Options.Display != "" {
			display := WorkPartDisplay(one.Options.Display)
			sent.Display = &display
		}
		served[string(one.Role)] = sent
	}
	return served, nil
}

// MissingRoles lists what a creator can still add to a work
func MissingRoles(workType string, parts []Part) []string {
	missing := []string{}
	definitions, _ := Definitions(workType)
	for _, defined := range definitions {
		if !defined.FromFile && indexOf(parts, defined.Role) < 0 {
			missing = append(missing, string(defined.Role))
		}
	}
	return missing
}

// SetPart replaces one part's content, or adds the part empty when content is left out
func SetPart(workType string, parts []Part, role Role, content json.RawMessage) ([]Part, error) {
	defined, ok := definitionOf(workType, role)
	if !ok {
		return nil, fmt.Errorf("%w: a %s has no %q part", ErrInvalid, workType, role)
	}
	if defined.FromFile {
		return nil, fmt.Errorf("%w: %s is read from the uploaded archive. Upload a new archive to change it",
			ErrInvalid, role.Label())
	}
	at := indexOf(parts, role)
	if at >= 0 && content == nil {
		return nil, fmt.Errorf("%w: send what %s should hold", ErrInvalid, role.Label())
	}
	var saved Content
	var err error
	if content == nil {
		saved, err = defined.Type.Empty()
	} else {
		saved, err = DecodeContent(defined.Type, content)
	}
	if err != nil {
		return nil, fmt.Errorf("%w: %s content is malformed: %v", ErrInvalid, role.Label(), err)
	}
	after := slices.Clone(parts)
	if at < 0 {
		return append(after, defined.holding(saved)), nil
	}
	after[at].Content = saved
	return after, nil
}

func indexOf(parts []Part, role Role) int {
	return slices.IndexFunc(parts, func(one Part) bool { return one.Role == role })
}
