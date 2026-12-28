package work

import (
	"encoding/json"
	"fmt"
	"slices"
)

// AddedText with Guide set is drawn as the page's own writing, such as an extension's README
type AddedText struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Title string `json:"title"`
	Text  string `json:"text"`
	Guide bool   `json:"guide,omitempty"`
}

func AddSections[Section any](look json.RawMessage, sections []Section, hidden []string) (json.RawMessage, error) {
	kept := map[string]json.RawMessage{}
	if len(look) > 0 {
		if err := json.Unmarshal(look, &kept); err != nil {
			return nil, fmt.Errorf("read a look: %w", err)
		}
	}
	added, away, err := sectionsOf(kept)
	if err != nil {
		return nil, err
	}
	for _, section := range sections {
		written, err := json.Marshal(section)
		if err != nil {
			return nil, fmt.Errorf("write an added section: %w", err)
		}
		added = append(added, written)
	}
	if kept["added"], err = json.Marshal(added); err != nil {
		return nil, err
	}
	if len(hidden) > 0 {
		if kept["hidden"], err = json.Marshal(append(away, hidden...)); err != nil {
			return nil, err
		}
	}
	return json.Marshal(kept)
}

// readers never get hidden sections or a theme that needs support
func ReaderLook(look json.RawMessage, supported bool) (json.RawMessage, error) {
	kept := map[string]json.RawMessage{}
	if err := json.Unmarshal(look, &kept); err != nil {
		return nil, fmt.Errorf("read a look: %w", err)
	}
	added, away, err := sectionsOf(kept)
	if err != nil {
		return nil, err
	}
	_, themed := kept["worn"]
	unthemed := themed && !supported
	if unthemed {
		delete(kept, "worn")
	}
	if len(added) == 0 || len(away) == 0 {
		if unthemed {
			return json.Marshal(kept)
		}
		return look, nil
	}
	shown := slices.DeleteFunc(added, func(section json.RawMessage) bool {
		var one struct {
			ID string `json:"id"`
		}
		return json.Unmarshal(section, &one) != nil || slices.Contains(away, one.ID)
	})
	if kept["added"], err = json.Marshal(shown); err != nil {
		return nil, err
	}
	return json.Marshal(kept)
}

func sectionsOf(look map[string]json.RawMessage) (added []json.RawMessage, hidden []string, err error) {
	added, hidden = []json.RawMessage{}, []string{}
	if held := look["added"]; held != nil {
		err = json.Unmarshal(held, &added)
	}
	if held := look["hidden"]; held != nil && err == nil {
		err = json.Unmarshal(held, &hidden)
	}
	if err != nil {
		return nil, nil, fmt.Errorf("read the sections of a look: %w", err)
	}
	return added, hidden, nil
}
