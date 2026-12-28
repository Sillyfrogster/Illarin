package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// compare reads a moved version back as the site does, and its errors never repeat a name or text
func (m *mover) compare(ctx context.Context, tx pgx.Tx, workID uuid.UUID, from old, to page) error {
	before := from.whole()
	after, err := readMoved(ctx, tx, workID, from.number)
	if err != nil {
		return err
	}
	before.RecordedAt = after.RecordedAt
	if err := private.RestorePrompts(ctx, tx, after.ID, after.Parts); err != nil {
		return errors.New("a private prompt has no text")
	}
	if !sameDetails(before, after) {
		return errors.New("its name, cover, tags or credits differ")
	}
	if !sameKept(before.Preserved, after.Preserved) {
		return errors.New("the data kept from its file differs")
	}
	if err := m.compareParts(ctx, tx, workID, before, after); err != nil {
		return err
	}
	if err := compareCounts(ctx, tx, from, to); err != nil {
		return err
	}
	if err := comparePage(from, to, after); err != nil {
		return err
	}
	if from.shown {
		if err := compareShelf(ctx, tx, workID, after); err != nil {
			return err
		}
	}
	if err := m.compareDownloads(ctx, tx, workID, before, after); err != nil {
		return err
	}
	m.moved.versions++
	m.moved.parts += len(after.Parts)
	m.moved.pictures += len(from.pictures) + len(to.pictures)
	m.moved.prompts += len(from.prompts)
	m.moved.sections += len(to.sections)
	return nil
}

func readMoved(ctx context.Context, tx pgx.Tx, workID uuid.UUID, number int) (work.FullVersion, error) {
	if number == 0 {
		return work.ReadWorking(ctx, tx, workID)
	}
	return work.ReadVersion(ctx, tx, workID, number)
}

func (from old) whole() work.FullVersion {
	texts, promptKeys := map[uuid.UUID]string{}, map[uuid.UUID]string{}
	for _, prompt := range from.prompts {
		texts[prompt.OwnerID], promptKeys[prompt.OwnerID] = prompt.Payload.Text, prompt.OwnerID.String()
		if prompt.SourceKey != nil {
			promptKeys[prompt.OwnerID] = *prompt.SourceKey
		}
	}
	whole := work.FullVersion{
		Version: work.Version{ID: from.id, Number: from.number}, Type: from.workType,
		OriginalFormat: from.format, OriginalFileID: from.originalFile, Metadata: from.about,
	}
	for _, one := range from.blocks {
		for _, element := range one.Elements {
			element.Hidden = one.Hidden
			if prompts, ok := element.Content.(part.PromptList); ok {
				prompts.Fragments = slices.Clone(prompts.Fragments)
				for at, fragment := range prompts.Fragments {
					if fragment.Private {
						prompts.Fragments[at].Text = texts[fragment.ID]
						prompts.Fragments[at].PrivateKey = promptKeys[fragment.ID]
					}
				}
				element.Content = prompts
			}
			whole.Parts = append(whole.Parts, element)
		}
	}
	for _, one := range from.kept {
		whole.Preserved = append(whole.Preserved, work.VersionPreserved(one))
	}
	slices.SortFunc(whole.Preserved, inReadOrder)
	return whole
}

func keptKey(one work.VersionPreserved) string {
	return one.Namespace + "\x00" + one.OwnerID.String() + "\x00" + one.Owner
}

// inReadOrder is the order kept data is read back in, which a download follows
func inReadOrder(a, b work.VersionPreserved) int {
	return strings.Compare(keptKey(a), keptKey(b))
}

// sameDetails leaves the look to comparePage, since the move adds to it
func sameDetails(before, after work.FullVersion) bool {
	a, b := before.Metadata, after.Metadata
	a.Look, b.Look = nil, nil
	return before.Type == after.Type && before.OriginalFormat == after.OriginalFormat &&
		reflect.DeepEqual(before.OriginalFileID, after.OriginalFileID) && reflect.DeepEqual(a, b)
}

func sameKept(before, after []work.VersionPreserved) bool {
	after = slices.Clone(after)
	slices.SortFunc(after, inReadOrder)
	return slices.EqualFunc(before, after, func(a, b work.VersionPreserved) bool {
		return keptKey(a) == keptKey(b) && sameJSON([]byte(a.Payload), []byte(b.Payload))
	})
}

func sameJSON(a, b []byte) bool {
	var one, other bytes.Buffer
	return json.Compact(&one, a) == nil && json.Compact(&other, b) == nil && bytes.Equal(one.Bytes(), other.Bytes())
}

func (m *mover) compareParts(ctx context.Context, tx pgx.Tx, workID uuid.UUID, before, after work.FullVersion) error {
	readBack := slices.Clone(after.Parts)
	if err := m.works.PutFiles(ctx, tx, workID, readBack); err != nil {
		return err
	}
	moved := map[part.Role]part.Part{}
	for _, one := range readBack {
		moved[one.Role] = one
	}
	for _, was := range before.Parts {
		now, found := moved[was.Role]
		if was.Role == "" || was.Role == part.RoleCreatorNotes && !found && (was.Hidden || was.Content.Empty()) {
			continue
		}
		if !found || was.Role != part.RoleCreatorNotes && (now.ID != was.ID || now.Hidden != was.Hidden) {
			return fmt.Errorf("its %s part is missing or out of place", was.Role)
		}
		if set, ok := was.Content.(part.ImageSet); ok && was.Role == part.RoleGallery {
			kept := now.Content.(part.ImageSet)
			if len(kept.Images) < len(set.Images) {
				return errors.New("its gallery lost pictures")
			}
			now.Content = part.ImageSet{Images: kept.Images[:len(set.Images):len(set.Images)]}
		}
		if was.Role != part.RoleCreatorNotes && !reflect.DeepEqual(was.Options, now.Options) {
			return fmt.Errorf("the options of its %s part differ", was.Role)
		}
		a, err := was.ContentJSON()
		if err != nil {
			return err
		}
		b, err := now.ContentJSON()
		if err != nil {
			return err
		}
		if !bytes.Equal(a, b) {
			return fmt.Errorf("its %s part differs", was.Role)
		}
	}
	return nil
}

func compareCounts(ctx context.Context, tx pgx.Tx, from old, to page) error {
	var prompts, pictures int
	ids := make([]uuid.UUID, len(from.prompts))
	keys := make([]*string, len(from.prompts))
	for i, one := range from.prompts {
		ids[i], keys[i] = one.OwnerID, one.SourceKey
	}
	if err := tx.QueryRow(ctx, `
		select (select count(*) from work_private_prompts moved
		          join unnest($3::uuid[], $4::text[]) was (id, source_key)
		            on was.id = moved.prompt_id and was.source_key is not distinct from moved.source_key
		         where moved.version_id = $1),
		       (select count(*) from work_version_media where version_id = $1 and media_id = any($2))
	`, from.id, slices.Concat(from.pictures, to.pictures), ids, keys).Scan(&prompts, &pictures); err != nil {
		return fmt.Errorf("count what was moved: %w", err)
	}
	if prompts != len(from.prompts) {
		return fmt.Errorf("it had %d private prompts and has %d", len(from.prompts), prompts)
	}
	if want := len(from.pictures) + len(to.pictures); pictures != want {
		return fmt.Errorf("it had %d pictures and has %d", want, pictures)
	}
	return nil
}

type pageSection struct{ ID, Title, Text, Caption, Picture string }

type pageLook struct {
	Added  []pageSection
	Hidden []string
}

func lookIn(version work.FullVersion) (pageLook, error) {
	var look pageLook
	if err := json.Unmarshal(version.Metadata.Look, &look); err != nil {
		return pageLook{}, errors.New("its page can't be read")
	}
	return look, nil
}

func comparePage(from old, to page, after work.FullVersion) error {
	want := from.about.Look
	if len(to.sections)+len(to.hidden) > 0 {
		var err error
		if want, err = work.AddSections(want, to.sections, to.hidden); err != nil {
			return errors.New("its old page can't be read")
		}
	}
	var expected, saved any
	if json.Unmarshal(want, &expected) != nil || json.Unmarshal(after.Metadata.Look, &saved) != nil ||
		!reflect.DeepEqual(expected, saved) {
		return errors.New("the look of its page differs")
	}
	look, err := lookIn(after)
	if err != nil {
		return err
	}
	for _, one := range from.blocks {
		for _, element := range one.Elements {
			if element.Content == nil || element.Content.Empty() {
				continue
			}
			if err := findSection(one, element, from.workType, look, after); err != nil {
				return err
			}
		}
	}
	return nil
}

func findSection(from oldBlock, element part.Part, workType string, look pageLook, after work.FullVersion) error {
	if element.Role == part.RoleCreatorNotes && from.Hidden && (workType == "character" || workType == "lorebook") {
		if !slices.Contains(look.Hidden, "notes") {
			return errors.New("its hidden notes are shown")
		}
		return nil
	}
	if element.Role != "" && !(element.Role == part.RoleCreatorNotes && from.Hidden) {
		return nil
	}
	lost := fmt.Errorf("a section made of a %s lost something", element.Type)
	if set, ok := element.Content.(part.ImageSet); ok {
		for _, image := range set.Images {
			if !pictureShown(image, from.Hidden, look, after) {
				return lost
			}
		}
		return nil
	}
	at := slices.IndexFunc(look.Added, func(one pageSection) bool { return one.ID == element.ID.String() })
	if at < 0 || slices.Contains(look.Hidden, element.ID.String()) != from.Hidden {
		return lost
	}
	if from.Title != nil && element.Role == "" && look.Added[at].Title != *from.Title {
		return lost
	}
	rest := look.Added[at].Text
	for _, word := range wordsOf(element.Content) {
		_, after, found := strings.Cut(rest, word)
		if !found {
			return lost
		}
		rest = after
	}
	return nil
}

func pictureShown(image part.ImageItem, hidden bool, look pageLook, after work.FullVersion) bool {
	if slices.ContainsFunc(look.Added, func(one pageSection) bool {
		return one.Picture == image.MediaID.String() && strings.Contains(one.Caption, image.Name) &&
			slices.Contains(look.Hidden, one.ID) == hidden
	}) {
		return true
	}
	return !hidden && slices.ContainsFunc(after.Parts, func(element part.Part) bool {
		set, ok := element.Content.(part.ImageSet)
		return ok && element.Role == part.RoleGallery && slices.ContainsFunc(set.Images, func(one part.ImageItem) bool {
			return one.MediaID == image.MediaID && strings.Contains(one.Name, image.Name)
		})
	})
}

// compareShelf reads the shelf again, so a piece the move passed over is missed here
func compareShelf(ctx context.Context, tx pgx.Tx, workID uuid.UUID, after work.FullVersion) error {
	look, err := lookIn(after)
	if err != nil {
		return err
	}
	rows, err := tx.Query(ctx, `
		select import_id, section, text, name, address, media_id from work_shelf_pieces
		 where work_id = $1 and placed_at is null`, workID)
	if err != nil {
		return fmt.Errorf("read the shelf: %w", err)
	}
	type piece struct {
		Import                       uuid.UUID
		Section, Text, Name, Address string
		Picture                      *uuid.UUID
	}
	pieces, err := pgx.CollectRows(rows, pgx.RowToStructByPos[piece])
	if err != nil {
		return fmt.Errorf("read the shelf: %w", err)
	}
	for _, one := range pieces {
		if one.Picture != nil {
			one.Address = "media:" + shelfPicture(one.Import, *one.Picture).String()
		}
		if !slices.ContainsFunc(look.Added, func(section pageSection) bool {
			return slices.Contains(look.Hidden, section.ID) && (one.Section == "" || section.Title == one.Section) &&
				strings.Contains(section.Text, one.Text) && strings.Contains(section.Text, one.Address) &&
				(one.Text != "" || strings.Contains(section.Text, unbracketed.Replace(one.Name)))
		}) {
			return errors.New("something on its shelf is missing or shown")
		}
	}
	return nil
}

func wordsOf(content part.Content) (words []string) {
	switch held := content.(type) {
	case part.Prose:
		words = append(words, held.Text)
	case part.TextSet:
		for _, one := range held.Texts {
			words = append(words, one.Name, one.Text)
		}
	case part.LinkList:
		for _, one := range held.Links {
			words = append(words, one.Label, one.URL, one.Note)
		}
	case part.FieldList:
		for _, one := range held.Fields {
			words = append(words, one.Name, one.Value)
		}
	}
	return words
}

func (m *mover) compareDownloads(ctx context.Context, tx pgx.Tx, workID uuid.UUID, before, after work.FullVersion) error {
	was, err := m.downloads.EveryFile(ctx, tx, workID, before)
	if err != nil {
		return err
	}
	now, err := m.downloads.EveryFile(ctx, tx, workID, after)
	if err != nil {
		return err
	}
	if len(was) != len(now) {
		return fmt.Errorf("it was offered in %d formats and is offered in %d", len(was), len(now))
	}
	for i, file := range was {
		if file.Format != now[i].Format || !bytes.Equal(file.Body, now[i].Body) || (file.Failed == nil) != (now[i].Failed == nil) {
			return fmt.Errorf("its %s file differs", file.Format)
		}
		if file.Failed != nil {
			m.moved.unwritten++
		} else {
			m.moved.downloads++
		}
	}
	return nil
}
