package upload

import (
	"context"
	"errors"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

const (
	openingTitle  = "About"
	shownSections = 3
)

// seedFromReadme turns a README into added sections and hides all but the first few
func (s *Service) seedFromReadme(ctx context.Context, file format.Inspection, read preparedImport) (preparedImport, error) {
	source := read.Parsed.Readme
	if source == nil {
		return read, nil
	}
	held := archivedImages(file)
	page := readReadme(source.Text, inArchive(source.Root, source.Folder, func(entry string) bool {
		_, ok := held[entry]
		return ok
	}))
	pictures, err := s.readmePictures(ctx, file, page, held)
	if err != nil {
		return preparedImport{}, err
	}
	read.Media = append(read.Media, pictures...)
	read.Sections, read.HiddenSections = readmeSections(page)
	return read, nil
}

func archivedImages(file format.Inspection) map[string]uint32 {
	held := make(map[string]uint32, len(file.Images))
	for _, image := range file.Images {
		if image.Location.Container == format.ZIP {
			held[image.Location.Name] = image.ID
		}
	}
	return held
}

func (s *Service) readmePictures(
	ctx context.Context, file format.Inspection, page readmePage, held map[string]uint32,
) ([]work.PreparedMedia, error) {
	var prepared []work.PreparedMedia
	add := func(entry string, role work.MediaRole) error {
		picture, ok, err := s.seededPicture(ctx, file, held[entry], role)
		if ok {
			prepared = append(prepared, picture)
		}
		return err
	}
	if page.Cover != nil {
		if err := add(page.Cover.Entry, work.MediaAvatar); err != nil {
			return nil, err
		}
	}
	stored := make(map[string]bool)
	for _, section := range slices.Concat([]readmeSection{page.Opening}, page.Sections) {
		for _, image := range section.Images {
			if stored[image.Entry] {
				continue
			}
			stored[image.Entry] = true
			if err := add(image.Entry, work.MediaGallery); err != nil {
				return nil, err
			}
		}
	}
	return prepared, nil
}

func (s *Service) seededPicture(
	ctx context.Context, file format.Inspection, image uint32, role work.MediaRole,
) (work.PreparedMedia, bool, error) {
	prepared, _, err := s.works.PrepareExtractedMedia(ctx, file, []format.Media{{Role: role, ImageID: image}})
	if errors.Is(err, mediaproc.ErrImageTooLarge) {
		return work.PreparedMedia{}, false, nil
	}
	if err != nil || len(prepared) == 0 {
		return work.PreparedMedia{}, false, err
	}
	prepared[0].Seeded = true
	return prepared[0], true, nil
}

func readmeSections(page readmePage) (sections []work.AddedText, hidden []string) {
	add := func(title, text string, shown bool) {
		if text == "" {
			return
		}
		section := work.AddedText{ID: uuid.NewString(), Kind: "text", Title: title, Text: text, Guide: true}
		sections = append(sections, section)
		if !shown {
			hidden = append(hidden, section.ID)
		}
	}
	add(openingTitle, page.Opening.Text, true)
	for index, section := range page.Sections {
		add(section.Title, section.Text, index < shownSections)
	}
	return sections, hidden
}
