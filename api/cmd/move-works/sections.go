package main

import (
	"errors"
	"fmt"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

type oldBlock struct {
	Definition block.DefinitionID `json:"definition"`
	Title      *string            `json:"title"`
	Hidden     bool               `json:"hidden"`
	Elements   []block.Element    `json:"elements"`
}

type addedPicture struct {
	ID      uuid.UUID `json:"id"`
	Kind    string    `json:"kind"`
	Picture uuid.UUID `json:"picture"`
	Caption string    `json:"caption"`
}

// titles are what the old page called a section its creator had not named
var titles = map[block.DefinitionID]string{
	"attributes":     "Attributes",
	"changelog":      "Changelog",
	"custom_block":   "New block",
	"image_prompts":  "Image prompts",
	"relationships":  "Relationships",
	"runs_best_with": "Runs best with",
	"usage":          "How to use this",
}

// split puts loose pictures in the gallery, where the page showed them, and out of downloads
func split(workType string, old []oldBlock) (parts []block.Block, sections []any, hidden []string, err error) {
	var loose []block.ImageItem
	var looseID uuid.UUID
	for _, from := range old {
		holder := block.Block{Definition: from.Definition, Hidden: from.Hidden}
		for _, element := range from.Elements {
			if element.Role == block.RoleCreatorNotes && from.Hidden {
				return nil, nil, nil, errors.New("its creator hid their notes, and there is no place to keep them hidden")
			}
			if element.Role != "" {
				holder.Elements = append(holder.Elements, element)
				continue
			}
			if set, ok := element.Content.(block.ImageSet); ok && !from.Hidden {
				for _, image := range set.Images {
					image.OmitFromDownloads = true
					loose = append(loose, image)
				}
				looseID = element.ID
				continue
			}
			made, ids, err := sectionsFrom(workType, from, element)
			if err != nil {
				return nil, nil, nil, err
			}
			sections = append(sections, made...)
			if from.Hidden {
				hidden = append(hidden, ids...)
			}
		}
		if len(holder.Elements) > 0 {
			parts = append(parts, holder)
		}
	}
	if len(loose) == 0 {
		return parts, sections, hidden, nil
	}
	for _, holder := range parts {
		for i, element := range holder.Elements {
			if set, ok := element.Content.(block.ImageSet); ok && element.Role == block.RoleGallery {
				set.Images = append(set.Images, loose...)
				holder.Elements[i].Content = set
				return parts, sections, hidden, nil
			}
		}
	}
	return append(parts, block.Block{Definition: block.Gallery, Elements: []block.Element{{
		ID: looseID, Type: block.TypeImageSet, Role: block.RoleGallery, Content: block.ImageSet{Images: loose},
	}}}), sections, hidden, nil
}

func sectionsFrom(workType string, from oldBlock, element block.Element) (sections []any, ids []string, err error) {
	if element.Content == nil || element.Content.Empty() {
		return nil, nil, nil
	}
	title := titles[from.Definition]
	if from.Title != nil {
		title = *from.Title
	}
	next := func() uuid.UUID {
		id := element.ID
		if len(ids) > 0 {
			id = uuid.NewSHA1(element.ID, fmt.Append(nil, len(ids)))
		}
		ids = append(ids, id.String())
		return id
	}
	write := func(title, text string) {
		sections = append(sections, work.AddedText{
			ID: next().String(), Kind: "text", Title: title, Text: text, Guide: true,
		})
	}
	switch content := element.Content.(type) {
	case block.Prose:
		write(title, content.Text)
	case block.TextSet:
		if workType == "extension" {
			for _, item := range content.Texts {
				write(firstOf(item.Name, title), item.Text)
			}
			break
		}
		texts := make([]string, 0, len(content.Texts))
		for _, item := range content.Texts {
			if item.Name != "" {
				texts = append(texts, "### "+item.Name+"\n"+item.Text)
			} else {
				texts = append(texts, item.Text)
			}
		}
		write(title, strings.Join(texts, "\n\n"))
	case block.LinkList:
		lines := make([]string, 0, len(content.Links))
		for _, link := range content.Links {
			line := "- [" + firstOf(link.Label, link.URL) + "](" + link.URL + ")"
			if link.Note != "" {
				line += "  \n" + link.Note
			}
			lines = append(lines, line)
		}
		write(title, strings.Join(lines, "\n"))
	case block.FieldList:
		lines := make([]string, 0, len(content.Fields))
		for _, field := range content.Fields {
			line := "- " + field.Value
			if field.Name != "" {
				line = "- **" + field.Name + ":** " + field.Value
			}
			lines = append(lines, line)
		}
		write(title, strings.Join(lines, "\n"))
	case block.ImageSet:
		for _, image := range content.Images {
			sections = append(sections, addedPicture{
				ID: next(), Kind: "picture", Picture: image.MediaID, Caption: image.Name,
			})
		}
	default:
		return nil, nil, fmt.Errorf("an added section holds a %s, which has no place on a page", element.Type)
	}
	return sections, ids, nil
}

func firstOf(one, other string) string {
	if one != "" {
		return one
	}
	return other
}
