package main

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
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

type page struct {
	parts    []block.Block
	sections []any
	hidden   []string
	pictures []uuid.UUID
}

func (p *page) add(more page) {
	p.sections = append(p.sections, more.sections...)
	p.hidden = append(p.hidden, more.hidden...)
	p.pictures = append(p.pictures, more.pictures...)
}

// split puts loose pictures in the gallery, where the page showed them, and out of downloads
func split(workType string, blocks []oldBlock) (page, error) {
	var made page
	var loose []block.ImageItem
	var looseID uuid.UUID
	hiddenGallery := slices.ContainsFunc(blocks, func(from oldBlock) bool {
		return from.Hidden && slices.ContainsFunc(from.Elements, func(one block.Element) bool { return one.Role == block.RoleGallery })
	})
	for _, from := range blocks {
		holder := block.Block{Definition: from.Definition, Hidden: from.Hidden}
		for _, element := range from.Elements {
			if element.Role == block.RoleCreatorNotes && from.Hidden {
				if workType == "character" || workType == "lorebook" {
					made.hidden = append(made.hidden, "notes")
				} else {
					title := block.RoleCreatorNotes.Label()
					element.Role, from.Title = "", &title
				}
			}
			if element.Role != "" {
				holder.Elements = append(holder.Elements, element)
				continue
			}
			if set, ok := element.Content.(block.ImageSet); ok {
				element.Content = named(set, from)
			}
			if set, ok := element.Content.(block.ImageSet); ok && !from.Hidden && !hiddenGallery {
				for _, image := range set.Images {
					image.OmitFromDownloads = true
					loose = append(loose, image)
				}
				looseID = element.ID
				continue
			}
			sections, ids, err := sectionsFrom(from, element)
			if err != nil {
				return page{}, err
			}
			made.sections = append(made.sections, sections...)
			if from.Hidden {
				made.hidden = append(made.hidden, ids...)
			}
		}
		if len(holder.Elements) > 0 {
			made.parts = append(made.parts, holder)
		}
	}
	if len(loose) == 0 {
		return made, nil
	}
	for _, holder := range made.parts {
		for i, element := range holder.Elements {
			if set, ok := element.Content.(block.ImageSet); ok && element.Role == block.RoleGallery {
				set.Images = slices.Concat(set.Images, loose)
				holder.Elements[i].Content = set
				return made, nil
			}
		}
	}
	made.parts = append(made.parts, block.Block{Definition: block.Gallery, Elements: []block.Element{{
		ID: looseID, Type: block.TypeImageSet, Role: block.RoleGallery, Content: block.ImageSet{Images: loose},
	}}})
	return made, nil
}

// named puts the title of a group of pictures into their captions, the only words a picture keeps
func named(set block.ImageSet, from oldBlock) block.ImageSet {
	if from.Title == nil || slices.ContainsFunc(from.Elements, func(one block.Element) bool {
		_, pictures := one.Content.(block.ImageSet)
		return !pictures && one.Content != nil && !one.Content.Empty()
	}) {
		return set
	}
	set.Images = slices.Clone(set.Images)
	for i, image := range set.Images {
		set.Images[i].Name = strings.TrimSuffix(*from.Title+": "+image.Name, ": ")
	}
	return set
}

// takeShelf copies pictures under the notes role, the one a page without a gallery doesn't show
func takeShelf(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (page, error) {
	rows, err := tx.Query(ctx, `
		select piece.import_id, coalesce(nullif(piece.section, ''), nullif(held.title, ''), 'About'),
		       piece.text, piece.name, piece.address, piece.media_id
		  from work_shelf_pieces piece join work_shelf_imports held on held.id = piece.import_id
		 where piece.work_id = $1 and piece.placed_at is null
		 order by held.created_at, held.id, piece.position, piece.created_at
	`, workID)
	if err != nil {
		return page{}, fmt.Errorf("read the shelf: %w", err)
	}
	type piece struct {
		Import                     uuid.UUID
		Title, Text, Name, Address string
		Picture                    *uuid.UUID
	}
	pieces, err := pgx.CollectRows(rows, pgx.RowToStructByPos[piece])
	if err != nil {
		return page{}, fmt.Errorf("read the shelf: %w", err)
	}
	var made page
	at := map[string]int{}
	for _, one := range pieces {
		text := one.Text
		if one.Picture != nil {
			kept := uuid.NewSHA1(one.Import, one.Picture[:])
			if _, err := tx.Exec(ctx, `
				insert into work_media (id, work_id, role, width, height, blob_id)
				select $1, work_id, 'notes', width, height, blob_id from work_media where id = $2
			`, kept, one.Picture); err != nil {
				return page{}, fmt.Errorf("keep a picture from the shelf: %w", err)
			}
			made.pictures = append(made.pictures, kept)
			one.Address = "media:" + kept.String()
		}
		if one.Address != "" {
			text = "![" + unbracketed.Replace(one.Name) + "](" + one.Address + ")"
		}
		id := uuid.NewSHA1(one.Import, []byte(one.Title)).String()
		if held, found := at[id]; found {
			section := made.sections[held].(work.AddedText)
			section.Text += "\n\n" + text
			made.sections[held] = section
			continue
		}
		at[id] = len(made.sections)
		made.sections = append(made.sections, work.AddedText{ID: id, Kind: "text", Title: one.Title, Text: text, Guide: true})
		made.hidden = append(made.hidden, id)
	}
	return made, nil
}

var unbracketed = strings.NewReplacer("[", "(", "]", ")", "\n", " ")

func sectionsFrom(from oldBlock, element block.Element) (sections []any, ids []string, err error) {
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
	write := func(text string) {
		sections = append(sections, work.AddedText{
			ID: next().String(), Kind: "text", Title: title, Text: text, Guide: true,
		})
	}
	switch content := element.Content.(type) {
	case block.Prose:
		write(content.Text)
	case block.TextSet:
		texts := make([]string, 0, len(content.Texts))
		for _, item := range content.Texts {
			if item.Name != "" {
				texts = append(texts, "### "+item.Name+"\n"+item.Text)
			} else {
				texts = append(texts, item.Text)
			}
		}
		write(strings.Join(texts, "\n\n"))
	case block.LinkList:
		lines := make([]string, 0, len(content.Links))
		for _, link := range content.Links {
			line := "- [" + firstOf(link.Label, link.URL) + "](" + link.URL + ")"
			if link.Note != "" {
				line += "  \n" + link.Note
			}
			lines = append(lines, line)
		}
		write(strings.Join(lines, "\n"))
	case block.FieldList:
		lines := make([]string, 0, len(content.Fields))
		for _, field := range content.Fields {
			line := "- " + field.Value
			if field.Name != "" {
				line = "- **" + field.Name + ":** " + field.Value
			}
			lines = append(lines, line)
		}
		write(strings.Join(lines, "\n"))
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
