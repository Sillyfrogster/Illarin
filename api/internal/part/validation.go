package part

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
)

const (
	MaxPayloadBytes    = 8 << 20
	MaxCollectionItems = 5000
	MaxItemBytes       = 8 << 20
)

func ValidateContentLimits(parts []Part) error {
	for _, element := range parts {
		items := contentItems(element.Content)
		if len(items) > MaxCollectionItems {
			return fmt.Errorf(
				"%s has %d items; the limit is %d",
				element.Role.Label(), len(items), MaxCollectionItems,
			)
		}
		for index, item := range items {
			encoded, err := json.Marshal(item)
			if err != nil {
				return fmt.Errorf("measure %s item %d: %w", element.Role.Label(), index+1, err)
			}
			if len(encoded) > MaxItemBytes {
				return fmt.Errorf(
					"%s item %d has %d bytes; the limit is %d",
					element.Role.Label(), index+1, len(encoded), MaxItemBytes,
				)
			}
		}
		payload, err := json.Marshal(element.Content)
		if err != nil {
			return fmt.Errorf("measure %s: %w", element.Role.Label(), err)
		}
		if len(payload) > MaxPayloadBytes {
			return fmt.Errorf(
				"%s payload has %d bytes; the limit is %d",
				element.Role.Label(), len(payload), MaxPayloadBytes,
			)
		}
	}
	return nil
}

// validateDownloadChoice keeps the gallery's export choice off the roles that have none.
func validateDownloadChoice(element Part, name string) error {
	if element.Role == RoleGallery {
		return nil
	}
	set, isSet := element.Content.(ImageSet)
	if !isSet {
		return nil
	}
	for index, image := range set.Images {
		if image.OmitFromDownloads {
			return fmt.Errorf(
				"%s image %d was told to stay out of downloads, which only a gallery image chooses",
				name, index+1,
			)
		}
	}
	return nil
}

func validateLooks(element Part, name string) error {
	set, isSet := element.Content.(ImageSet)
	if !isSet {
		return nil
	}
	if element.Role == RoleLooks {
		if slices.ContainsFunc(set.Images, func(one ImageItem) bool { return one.Look == nil }) {
			return fmt.Errorf("%s holds a picture that isn't a look", name)
		}
	} else if slices.ContainsFunc(set.Images, func(one ImageItem) bool { return one.Look != nil }) {
		return fmt.Errorf("%s holds a look, which only a character's looks can", name)
	}
	return nil
}

func validateItemIDs(element Part, name string) error {
	seen := make(map[uuid.UUID]struct{})
	for index, id := range ItemIDs(element.Content) {
		if id == uuid.Nil {
			return fmt.Errorf("%s item %d must keep an id before saving", name, index+1)
		}
		if _, taken := seen[id]; taken {
			return fmt.Errorf(
				"two items in %s use the same id. Give each one its own before saving", name,
			)
		}
		seen[id] = struct{}{}
	}
	return nil
}

func contentItems(content Content) []any {
	var items []any
	switch value := content.(type) {
	case TextSet:
		for _, item := range value.Texts {
			items = append(items, item)
		}
	case DialogueSample:
		for _, item := range value.Turns {
			items = append(items, item)
		}
	case ImageSet:
		for _, item := range value.Images {
			items = append(items, item)
		}
	case FieldList:
		for _, item := range value.Fields {
			items = append(items, item)
		}
	case LinkList:
		for _, item := range value.Links {
			items = append(items, item)
		}
	case EntryTable:
		for _, item := range value.Entries {
			items = append(items, item)
		}
	case PromptList:
		for _, item := range value.Groups {
			items = append(items, item)
		}
		for _, item := range value.Fragments {
			items = append(items, item)
		}
	case VariableSchema:
		for _, item := range value.Variables {
			items = append(items, item)
		}
	case SettingGroup:
		for _, item := range value.Settings {
			items = append(items, item)
		}
	case ScriptList:
		for _, item := range value.Scripts {
			items = append(items, item)
		}
	case ColorSet:
		for _, mode := range value.Modes {
			for _, item := range mode.Colors {
				items = append(items, item)
			}
		}
	case StylesheetSet:
		for _, item := range value.Stylesheets {
			items = append(items, item)
		}
		for _, item := range value.Files {
			items = append(items, item)
		}
	case RecordList:
		for _, item := range value.Records {
			items = append(items, item)
		}
		for _, item := range value.carried() {
			items = append(items, item)
		}
	}
	return items
}

func ValidateParts(parts []Part) error {
	if err := ValidateContentLimits(parts); err != nil {
		return err
	}
	identities := make(map[uuid.UUID]string, len(parts))
	for i, element := range parts {
		name := partName(element, i)
		if element.ID == uuid.Nil {
			return fmt.Errorf("%s must keep a valid id before saving", name)
		}
		if prior, exists := identities[element.ID]; exists {
			return fmt.Errorf("%s and %s use the same id. Give each its own id before saving", prior, name)
		}
		identities[element.ID] = name
		if err := validateItemIDs(element, name); err != nil {
			return err
		}
		if err := validateDownloadChoice(element, name); err != nil {
			return err
		}
		if err := validateLooks(element, name); err != nil {
			return err
		}
	}
	return nil
}

func partName(element Part, index int) string {
	if name := element.Label(); name != "" {
		return name
	}
	return fmt.Sprintf("Part %d", index+1)
}

func joinWithOr(names []string) string {
	switch len(names) {
	case 0:
		return ""
	case 1:
		return names[0]
	default:
		return strings.Join(names[:len(names)-1], ", ") + " or " + names[len(names)-1]
	}
}
