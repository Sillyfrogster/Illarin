package main

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type oldBlock struct {
	Definition string      `json:"definition"`
	Title      *string     `json:"title"`
	Hidden     bool        `json:"hidden"`
	Elements   []part.Part `json:"elements"`
}

type addedPicture struct {
	ID      uuid.UUID `json:"id"`
	Kind    string    `json:"kind"`
	Picture uuid.UUID `json:"picture"`
	Caption string    `json:"caption"`
}

// titles are what the old page called a section its creator had not named
var titles = map[string]string{
	"attributes":     "Attributes",
	"changelog":      "Changelog",
	"custom_block":   "New block",
	"image_prompts":  "Image prompts",
	"relationships":  "Relationships",
	"runs_best_with": "Runs best with",
	"usage":          "How to use this",
}

type page struct {
	parts    []part.Part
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
	var loose []part.ImageItem
	var looseID uuid.UUID
	hiddenGallery := slices.ContainsFunc(blocks, func(from oldBlock) bool {
		return from.Hidden && slices.ContainsFunc(from.Elements, func(one part.Part) bool { return one.Role == part.RoleGallery })
	})
	for _, from := range blocks {
		for _, element := range from.Elements {
			if element.Role == part.RoleCreatorNotes && from.Hidden {
				if workType == "character" || workType == "lorebook" {
					made.hidden = append(made.hidden, "notes")
				} else {
					title := part.RoleCreatorNotes.Label()
					element.Role, from.Title = "", &title
				}
			}
			if element.Role != "" {
				element.Hidden = from.Hidden
				made.parts = append(made.parts, element)
				continue
			}
			if set, ok := element.Content.(part.ImageSet); ok {
				element.Content = named(set, from)
			}
			if set, ok := element.Content.(part.ImageSet); ok && !from.Hidden && !hiddenGallery {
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
	}
	if len(loose) == 0 {
		return made, nil
	}
	for i, element := range made.parts {
		if set, ok := element.Content.(part.ImageSet); ok && element.Role == part.RoleGallery {
			set.Images = slices.Concat(set.Images, loose)
			made.parts[i].Content = set
			return made, nil
		}
	}
	made.parts = append(made.parts, part.Part{
		ID: looseID, Type: part.TypeImageSet, Role: part.RoleGallery, Content: part.ImageSet{Images: loose},
	})
	return made, nil
}

// named puts the title of a group of pictures into their captions, the only words a picture keeps
func named(set part.ImageSet, from oldBlock) part.ImageSet {
	if from.Title == nil || slices.ContainsFunc(from.Elements, func(one part.Part) bool {
		_, pictures := one.Content.(part.ImageSet)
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
			kept := shelfPicture(one.Import, *one.Picture)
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

func shelfPicture(from, picture uuid.UUID) uuid.UUID {
	return uuid.NewSHA1(from, picture[:])
}

var unbracketed = strings.NewReplacer("[", "(", "]", ")", "\n", " ")

func sectionsFrom(from oldBlock, element part.Part) (sections []any, ids []string, err error) {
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
	case part.Prose:
		write(content.Text)
	case part.TextSet:
		texts := make([]string, 0, len(content.Texts))
		for _, item := range content.Texts {
			if item.Name != "" {
				texts = append(texts, "### "+item.Name+"\n"+item.Text)
			} else {
				texts = append(texts, item.Text)
			}
		}
		write(strings.Join(texts, "\n\n"))
	case part.LinkList:
		lines := make([]string, 0, len(content.Links))
		for _, link := range content.Links {
			line := "- [" + firstOf(link.Label, link.URL) + "](" + link.URL + ")"
			if link.Note != "" {
				line += "  \n" + link.Note
			}
			lines = append(lines, line)
		}
		write(strings.Join(lines, "\n"))
	case part.FieldList:
		lines := make([]string, 0, len(content.Fields))
		for _, field := range content.Fields {
			line := "- " + field.Value
			if field.Name != "" {
				line = "- **" + field.Name + ":** " + field.Value
			}
			lines = append(lines, line)
		}
		write(strings.Join(lines, "\n"))
	case part.ImageSet:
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
