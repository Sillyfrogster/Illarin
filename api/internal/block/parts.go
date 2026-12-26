package block

import (
	"encoding/json"
	"fmt"
	"slices"

	"github.com/google/uuid"
)

// ServeParts writes what a work holds the way the API sends it, by role
func ServeParts(workType string, blocks []Block) (map[string]WorkPart, error) {
	parts := make(map[string]WorkPart)
	for _, holder := range blocks {
		for _, element := range holder.Elements {
			content, err := element.ContentJSON()
			if err != nil {
				return nil, err
			}
			_, defined, _ := placeOf(workType, element.Role)
			served := WorkPart{
				Content: content, FromFile: defined.FromFile, Hidden: holder.Hidden,
				IsEmpty: element.Content == nil || element.Content.Empty(),
				Label:   element.Label(), Type: ElementType(element.Type),
			}
			if element.Options.Display != "" {
				display := WorkPartDisplay(element.Options.Display)
				served.Display = &display
			}
			parts[string(element.Role)] = served
		}
	}
	return parts, nil
}

// MissingRoles lists what a creator can still add to a work
func MissingRoles(workType string, blocks []Block) []string {
	held := Elements(blocks)
	missing := []string{}
	definitions, _ := Definitions(workType)
	for _, definition := range definitions {
		for _, defined := range definition.Elements {
			if !defined.FromFile && !slices.ContainsFunc(held, func(one Element) bool { return one.Role == defined.Role }) {
				missing = append(missing, string(defined.Role))
			}
		}
	}
	return missing
}

// SetPart returns the blocks with one part's content replaced, or added empty when content is left out
func SetPart(workType string, blocks []Block, role Role, content json.RawMessage) ([]Block, error) {
	definition, defined, ok := placeOf(workType, role)
	if !ok {
		return nil, fmt.Errorf("%w: a %s has no %q part", ErrInvalid, workType, role)
	}
	if defined.FromFile {
		return nil, fmt.Errorf("%w: %s is read from the uploaded archive. Upload a new archive to change it",
			ErrInvalid, role.Label())
	}
	after := slices.Clone(blocks)
	at := slices.IndexFunc(after, func(holder Block) bool { return holder.Definition == definition.ID })
	if at < 0 {
		at = len(after)
		after = append(after, Block{ID: uuid.New(), Definition: definition.ID})
	}
	elements := slices.Clone(after[at].Elements)
	after[at].Elements = elements
	held := slices.IndexFunc(elements, func(one Element) bool { return one.Role == role })
	if held >= 0 && content == nil {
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
	if held >= 0 {
		elements[held].Content = saved
	} else {
		after[at].Elements = append(elements, Element{
			ID: uuid.New(), Type: defined.Type, Role: role, Options: defined.Options, Content: saved,
		})
	}
	return after, nil
}
