package part

import (
	"fmt"
	"slices"

	"github.com/google/uuid"
)

// Place puts what a file held in page order, and adds the empty parts every work of the type has
func Place(workType string, read []Part) ([]Part, error) {
	definitions, ok := Definitions(workType)
	if !ok {
		return nil, fmt.Errorf("no parts are defined for type %q", workType)
	}
	left := slices.Clone(read)
	placed := make([]Part, 0, len(definitions))
	for _, defined := range definitions {
		at := slices.IndexFunc(left, func(one Part) bool {
			return one.Role == defined.Role && one.Type == defined.Type
		})
		if at >= 0 {
			found := left[at]
			left = slices.Delete(left, at, at+1)
			if found.ID == uuid.Nil {
				found.ID = uuid.New()
			}
			found.Options = defined.Options
			placed = append(placed, found)
			continue
		}
		if !defined.Pinned {
			continue
		}
		content, err := defined.Type.Empty()
		if err != nil {
			return nil, err
		}
		placed = append(placed, defined.holding(content))
	}
	if len(left) > 0 {
		return nil, fmt.Errorf("type %q has nowhere to put a %s part", workType, left[0].Role)
	}
	return placed, nil
}

func (d Definition) holding(content Content) Part {
	return Part{ID: uuid.New(), Type: d.Type, Role: d.Role, Options: d.Options, Content: content}
}
