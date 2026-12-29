package part

import (
	"slices"

	"github.com/google/uuid"
)

func WearLook(parts []Part, id uuid.UUID) ([]Part, ImageItem, bool) {
	at := indexOf(parts, RoleLooks)
	if at < 0 {
		return nil, ImageItem{}, false
	}
	set, _ := parts[at].Content.(ImageSet)
	picked := slices.IndexFunc(set.Images, func(one ImageItem) bool { return one.ID == id && one.Look != nil })
	if picked < 0 {
		return nil, ImageItem{}, false
	}
	item := set.Images[picked]
	worn := slices.Clone(parts)
	for role, text := range map[Role]string{
		RoleDescription: item.Look.Description, RolePersonality: item.Look.Personality, RoleScenario: item.Look.Scenario,
	} {
		if text == "" {
			continue
		}
		at := indexOf(worn, role)
		if at < 0 {
			at = len(worn)
			worn = append(worn, Part{ID: uuid.New(), Type: TypeProse, Role: role})
		}
		worn[at].Content = Prose{Text: text}
	}
	if at := indexOf(worn, RoleGreetings); at >= 0 && item.Look.Greeting != nil {
		worn[at].Content = opensWith(worn[at].Content, *item.Look.Greeting)
	}
	return worn, item, true
}

func opensWith(content Content, id uuid.UUID) Content {
	set, _ := content.(TextSet)
	at := slices.IndexFunc(set.Texts, func(one TextItem) bool { return one.ID == id })
	if at < 0 {
		return content
	}
	rest := slices.Delete(slices.Clone(set.Texts), at, at+1)
	return TextSet{Texts: append([]TextItem{set.Texts[at]}, rest...)}
}
