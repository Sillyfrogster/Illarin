package download

import (
	"context"
	"errors"
	"fmt"
	"io"
	"regexp"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrFormatNotOffered = errors.New("that download is not offered for this work")

var ErrPrivatePrompts = errors.New("this work has private prompts, so only a send carries it")

var errNoSuchLook = fmt.Errorf("%w: this work has no such look", ErrFormatNotOffered)

var ErrExportImageUnreadable = errors.New("an image this download needs could not be read")

// GallerySelection is one reader's choice of gallery images for one download.
type GallerySelection struct {
	Images []uuid.UUID
}

func (g *GallerySelection) holds(mediaID uuid.UUID) bool {
	return slices.Contains(g.Images, mediaID)
}

type Export struct {
	format.MainFile
	Filename string
	Format   string
	Record   *Record
}

type exportSubject struct {
	workID         uuid.UUID
	workType       string
	name           string
	originalFormat string
	header         format.Header
	parts          []part.Part
	cover          *uuid.UUID
	ownerID        *uuid.UUID
	lifecycle      work.Lifecycle
	originalFileID *uuid.UUID
	versionNumber  *int
	gallery        *GallerySelection
	version        work.FullVersion
	// older says the reader asked for one version by its number
	older bool
	look  string
}

var notePicture = regexp.MustCompile(`\]\(media:[0-9a-fA-F-]{36}`)

func (s *Service) OpenExport(
	ctx context.Context,
	workID uuid.UUID,
	viewerID *uuid.UUID,
	formatID string,
	gallery *GallerySelection,
	look *uuid.UUID,
) (Export, error) {
	tx, err := s.works.BeginReadSnapshot(ctx)
	if err != nil {
		return Export{}, fmt.Errorf("begin export snapshot: %w", err)
	}
	defer tx.Rollback(ctx)

	subject, err := s.exportSubject(ctx, tx, workID, viewerID, work.ReadShown, false)
	if err != nil {
		return Export{}, err
	}
	subject.gallery = gallery
	if private.HasPromptFragments(subject.parts) {
		return Export{}, ErrPrivatePrompts
	}
	offered := s.reg.OfferedFormats(subject.capability())
	if !offersFormat(offered, formatID) {
		return Export{}, ErrFormatNotOffered
	}
	module, known := s.reg.ByID(formatID)
	if !known {
		return Export{}, ErrFormatNotOffered
	}
	declaration := module.Declaration()
	writer, writes := module.(format.Writer)
	if !writes {
		return Export{}, ErrFormatNotOffered
	}
	if subject, err = subject.wearing(look, declaration); err != nil {
		return Export{}, err
	}
	written, err := s.writeExport(ctx, tx, subject, writer)
	if err != nil {
		return Export{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Export{}, fmt.Errorf("finish export snapshot: %w", err)
	}
	return subject.export(written, formatID, declaration.Label, viewerID), nil
}

func (subject exportSubject) export(
	written format.MainFile,
	formatID, label string,
	viewerID *uuid.UUID,
) Export {
	export := Export{
		MainFile: written, Format: formatID,
		Filename: format.Filename(subject.name+" "+subject.look, subject.versionName(), label, written.Extension),
	}
	if subject.lifecycle == work.LifecyclePublished {
		record := newRecord(subject.workID, subject.originalFileID, subject.versionNumber, formatID, subject.ownerID, viewerID)
		export.Record = &record
	}
	return export
}

// a format that holds every look ignores the one picked
func (subject exportSubject) wearing(id *uuid.UUID, in format.Declaration) (exportSubject, error) {
	if id == nil || in.Roles[part.RoleLooks].Write.Grade != format.SupportNone {
		return subject, nil
	}
	worn, item, held := part.WearLook(subject.parts, *id)
	if !held {
		return exportSubject{}, errNoSuchLook
	}
	subject.parts, subject.cover, subject.look = worn, &item.MediaID, item.Name
	return subject, nil
}

func (subject exportSubject) versionName() string {
	if !subject.older {
		return ""
	}
	return fmt.Sprintf("version %d", subject.version.Number)
}

// a receiver who owns the work gets their latest edits, and anyone else gets what is published
func (s *Service) OpenExportForSend(
	ctx context.Context,
	workID uuid.UUID,
	receiverID uuid.UUID,
	formatID string,
	published int,
) (Export, error) {
	tx, err := s.works.BeginReadSnapshot(ctx)
	if err != nil {
		return Export{}, fmt.Errorf("begin send export snapshot: %w", err)
	}
	defer tx.Rollback(ctx)

	owned, err := work.OwnsWork(ctx, tx, workID, receiverID)
	if err != nil {
		return Export{}, err
	}
	read := work.ReadShown
	if owned {
		read = work.ReadWorking
	}
	subject, err := s.exportSubject(ctx, tx, workID, &receiverID, read, false)
	if err != nil {
		return Export{}, err
	}
	if !isPublishedAs(subject.versionNumber, published) {
		return Export{}, work.ErrNotFound
	}
	if err := private.RestorePrompts(ctx, tx, subject.version.ID, subject.parts); err != nil {
		return Export{}, err
	}
	if !offersFormat(s.reg.OfferedFormats(subject.capability()), formatID) {
		return Export{}, ErrFormatNotOffered
	}
	module, known := s.reg.ByID(formatID)
	if !known {
		return Export{}, ErrFormatNotOffered
	}
	writer, writes := module.(format.Writer)
	if !writes {
		return Export{}, ErrFormatNotOffered
	}
	written, err := s.writeExport(ctx, tx, subject, writer)
	if err != nil {
		return Export{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Export{}, fmt.Errorf("finish send export snapshot: %w", err)
	}
	export := subject.export(written, formatID, module.Declaration().Label, nil)
	if export.Record != nil {
		export.Record.Access = AccessApp
	}
	return export, nil
}

// a draft that was never published counts as 0
func isPublishedAs(number *int, published int) bool {
	if number == nil {
		return published == 0
	}
	return *number == published
}

type VersionFile struct {
	Format string
	Body   []byte
	Failed error
}

// EveryFile writes a version, private prompts included, in each format it offers
func (s *Service) EveryFile(ctx context.Context, q db.DBTX, workID uuid.UUID, version work.FullVersion) ([]VersionFile, error) {
	var files []VersionFile
	err := s.writeOffered(ctx, q, subjectOf(workID, version), func(offered format.Offered, written format.MainFile, failed error) error {
		body, err := written.Bytes()
		if failed == nil {
			failed = err
		}
		files = append(files, VersionFile{Format: offered.Format, Body: body, Failed: failed})
		return nil
	})
	return files, err
}

func (s *Service) writeOffered(
	ctx context.Context, q db.DBTX, subject exportSubject,
	take func(offered format.Offered, written format.MainFile, failed error) error,
) error {
	for _, offered := range s.reg.OfferedFormats(subject.capability()) {
		module, _ := s.reg.ByID(offered.Format)
		writer, writes := module.(format.Writer)
		if !writes {
			continue
		}
		written, failed := s.writeExport(ctx, q, subject, writer)
		if ctx.Err() != nil {
			return ctx.Err()
		}
		if err := take(offered, written, failed); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) writeExport(
	ctx context.Context,
	q db.DBTX,
	subject exportSubject,
	writer format.Writer,
) (format.MainFile, error) {
	travelling := subject.travellingParts()
	s.writeOutNotes(travelling)
	if err := s.works.PutFiles(ctx, q, subject.workID, travelling); err != nil {
		return format.MainFile{}, err
	}
	work := format.ExportWork{
		ID: subject.workID, RecordedAt: subject.version.RecordedAt,
		Type: subject.workType, Header: subject.header, Parts: travelling,
	}
	cover, images, err := s.exportImages(ctx, q, subject, travelling)
	if err != nil {
		return format.MainFile{}, err
	}
	work.Cover, work.Images = cover, images
	if work.LeftOut, err = leftOutPictures(ctx, q, subject); err != nil {
		return format.MainFile{}, err
	}
	work.Preserved = s.travellingPreservedData(subject, writer.ID())
	if declaration, known := s.reg.Declaration(writer.ID()); known && declaration.KeepsUpload {
		work.Upload, err = s.readUpload(ctx, q, subject)
		if err != nil {
			return format.MainFile{}, err
		}
	}
	written, err := writer.Write(ctx, work)
	if err != nil {
		return format.MainFile{}, fmt.Errorf("write %s: %w", writer.ID(), err)
	}
	if len(written.Body) > format.MaxHeldBytes {
		return format.MainFile{}, format.ErrExportTooLarge
	}
	return written, nil
}

// writeOutNotes gives pictures in the notes their full address, the only kind an app can open
func (s *Service) writeOutNotes(parts []part.Part) {
	for i, element := range parts {
		notes, written := element.Content.(part.Prose)
		if !written || element.Role != part.RoleCreatorNotes {
			continue
		}
		parts[i].Content = part.Prose{Text: notePicture.ReplaceAllStringFunc(notes.Text, func(found string) string {
			id, err := uuid.Parse(strings.TrimPrefix(found, "](media:"))
			if err != nil {
				return found
			}
			return "](" + s.works.ExportMediaURL(id, false)
		})}
	}
}

// readUpload reads the file behind the version being exported.
func (s *Service) readUpload(ctx context.Context, q db.DBTX, subject exportSubject) ([]byte, error) {
	if subject.originalFileID == nil {
		return nil, fmt.Errorf("%w: no upload is recorded for this version", ErrFormatNotOffered)
	}
	var blobID uuid.UUID
	if err := q.QueryRow(ctx,
		`select blob_id from work_original_files where id = $1 and work_id = $2`,
		*subject.originalFileID, subject.workID,
	).Scan(&blobID); err != nil {
		return nil, fmt.Errorf("find the upload to export: %w", err)
	}
	upload, err := s.blobMedia(ctx, blobID, 0)
	if err != nil {
		return nil, fmt.Errorf("read the upload to export: %w", err)
	}
	return upload.Read()
}

// travellingParts drops the gallery images this download leaves behind
func (subject exportSubject) travellingParts() []part.Part {
	parts := slices.Clone(subject.parts)
	for i, element := range parts {
		if element.Role != part.RoleGallery {
			continue
		}
		set, isSet := element.Content.(part.ImageSet)
		if !isSet {
			continue
		}
		travelling := make([]part.ImageItem, 0, len(set.Images))
		for _, image := range set.Images {
			if subject.carries(image) {
				travelling = append(travelling, image)
			}
		}
		parts[i].Content = part.ImageSet{Images: travelling}
	}
	return parts
}

func leftOutPictures(ctx context.Context, q db.DBTX, subject exportSubject) ([]format.Digest, error) {
	var left []uuid.UUID
	for _, element := range subject.parts {
		set, isSet := element.Content.(part.ImageSet)
		if !isSet || element.Role != part.RoleGallery {
			continue
		}
		for _, image := range set.Images {
			if !subject.carries(image) {
				left = append(left, image.MediaID)
			}
		}
	}
	if len(left) == 0 {
		return nil, nil
	}
	rows, err := q.Query(ctx, `
		select blob.sha256
		  from work_media media
		  join work_version_media kept on kept.media_id = media.id
		  join blobs blob on blob.id = media.blob_id
		 where kept.version_id = $1 and media.id = any($2) and not media.is_extracted
	`, subject.version.ID, left)
	if err != nil {
		return nil, fmt.Errorf("list the pictures left out: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (format.Digest, error) {
		var digest []byte
		err := row.Scan(&digest)
		return format.Digest(digest), err
	})
}

func (subject exportSubject) carries(image part.ImageItem) bool {
	if subject.gallery == nil {
		return !image.OmitFromDownloads
	}
	return subject.gallery.holds(image.MediaID)
}

func (subject exportSubject) capability() format.CapabilitySubject {
	return format.CapabilitySubject{
		Type: subject.workType, OriginalFormat: subject.originalFormat, Parts: subject.parts,
		Preserved: subject.preserved(),
	}
}

func offersFormat(offered []format.Offered, formatID string) bool {
	for _, candidate := range offered {
		if candidate.Format == formatID {
			return true
		}
	}
	return false
}

type readVersion func(context.Context, pgx.Tx, uuid.UUID) (work.FullVersion, error)

// exportSubject finds a work hidden by its owner's closing account only when withHidden is set
func (s *Service) exportSubject(
	ctx context.Context,
	tx pgx.Tx,
	workID uuid.UUID,
	viewerID *uuid.UUID,
	read readVersion,
	withHidden bool,
) (exportSubject, error) {
	var ownerID *uuid.UUID
	var lifecycle work.Lifecycle
	var published *int
	err := tx.QueryRow(ctx, `
		select work.owner_id, work.lifecycle,
		       (select number from work_versions where id = work.published_version_id)
		  from works work
		 where work.id = $1
		   and (work.id in (select id from linked_works)
		        or work.owner_id = $2
		           and (work.deleted_at is null
		                or $3 and work.deleted_at = (select closing_since from users where id = $2)))
	`, workID, viewerID, withHidden).Scan(&ownerID, &lifecycle, &published)
	if errors.Is(err, pgx.ErrNoRows) {
		return exportSubject{}, work.ErrNotFound
	}
	if err != nil {
		return exportSubject{}, fmt.Errorf("find the work to export: %w", err)
	}
	version, err := read(ctx, tx, workID)
	if err != nil {
		return exportSubject{}, err
	}
	subject := subjectOf(workID, version)
	subject.ownerID, subject.lifecycle, subject.versionNumber = ownerID, lifecycle, published
	return subject, nil
}

func subjectOf(workID uuid.UUID, version work.FullVersion) exportSubject {
	about := version.Metadata
	return exportSubject{
		workID: workID, workType: version.Type, name: about.Name, originalFormat: version.OriginalFormat,
		header: format.Header{
			Name: about.Name, Blurb: about.Blurb, WorkVersion: about.WorkVersion,
			CreditedAuthor: about.CreditedAuthor, Nickname: about.Nickname,
		},
		parts: version.Parts, cover: about.Cover, originalFileID: version.OriginalFileID, version: version,
	}
}

// an imported character's drafting notes stay out of its files
const draftingNotes = "weaver"

func (s *Service) travellingPreservedData(subject exportSubject, formatID string) []format.Remainder {
	if subject.originalFormat == "" {
		return nil
	}
	written, writes := s.reg.Declaration(formatID)
	if !writes || !s.reg.TravelsWithOriginalFormat(subject.originalFormat, written) {
		return nil
	}
	return slices.DeleteFunc(subject.preserved(), func(row format.Remainder) bool {
		return subject.originalFormat == format.OriginalFormatV1 && row.Namespace == draftingNotes
	})
}

func (subject exportSubject) preserved() []format.Remainder {
	preserved := make([]format.Remainder, 0, len(subject.version.Preserved))
	for _, row := range subject.version.Preserved {
		preserved = append(preserved, format.Remainder{
			Owner: format.Owner(row.Owner), OwnerID: row.OwnerID,
			Namespace: row.Namespace, Payload: []byte(row.Payload),
		})
	}
	return preserved
}

func (s *Service) exportImages(
	ctx context.Context,
	q db.DBTX,
	subject exportSubject,
	travelling []part.Part,
) (*format.ExportMedia, map[uuid.UUID]format.ExportMedia, error) {
	wanted := make([]uuid.UUID, 0)
	for _, element := range travelling {
		switch content := element.Content.(type) {
		case part.ImageSet:
			for _, image := range content.Images {
				wanted = append(wanted, image.MediaID)
			}
		case part.RecordList:
			for _, record := range content.Records {
				if record.AvatarURL != nil {
					wanted = append(wanted, *record.AvatarURL)
				}
			}
		}
	}
	coverID := subject.cover
	if coverID != nil {
		wanted = append(wanted, *coverID)
	}
	if len(wanted) == 0 {
		return nil, map[uuid.UUID]format.ExportMedia{}, nil
	}

	rows, err := q.Query(ctx, `
		select media.id, media.blob_id, blob.byte_size, case when not media.is_extracted then blob.sha256 end
		  from work_media media
		  join work_version_media kept on kept.media_id = media.id
		  join blobs blob on blob.id = media.blob_id
		 where kept.version_id = $1 and media.id = any($2)
	`, subject.version.ID, wanted)
	if err != nil {
		return nil, nil, fmt.Errorf("list the pictures to export: %w", err)
	}
	defer rows.Close()
	images := make(map[uuid.UUID]format.ExportMedia, len(wanted))
	type blob struct {
		id     uuid.UUID
		size   int64
		digest []byte
	}
	blobs := make(map[uuid.UUID]blob, len(wanted))
	for rows.Next() {
		var mediaID uuid.UUID
		var found blob
		if err := rows.Scan(&mediaID, &found.id, &found.size, &found.digest); err != nil {
			return nil, nil, fmt.Errorf("read a picture to export: %w", err)
		}
		blobs[mediaID] = found
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("list the pictures to export: %w", err)
	}

	private := subject.lifecycle == work.LifecycleDraft
	for mediaID, found := range blobs {
		picture, err := s.blobMedia(ctx, found.id, found.size)
		if err != nil {
			return nil, nil, fmt.Errorf("%w: picture %s: %w", ErrExportImageUnreadable, mediaID, err)
		}
		copy(picture.Added[:], found.digest)
		picture.URL = s.works.ExportMediaURL(mediaID, private)
		images[mediaID] = picture
	}
	var cover *format.ExportMedia
	if coverID != nil {
		if picture, held := images[*coverID]; held {
			cover = &picture
			delete(images, *coverID)
		}
	}
	return cover, images, nil
}

func (s *Service) blobMedia(ctx context.Context, blobID uuid.UUID, size int64) (format.ExportMedia, error) {
	media := format.ExportMedia{
		Size: size, Open: func() (io.ReadCloser, error) { return s.store.Open(ctx, blobID) },
	}
	opened, err := media.Open()
	if err != nil {
		return format.ExportMedia{}, err
	}
	defer opened.Close()
	start := make([]byte, 512)
	read, err := io.ReadFull(opened, start)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return format.ExportMedia{}, err
	}
	media.MediaType = mediaproc.TypeOf(start[:read])
	return media, nil
}

// not counted as a download
func (s *Service) WriteTheme(ctx context.Context, workID uuid.UUID, formatID string) ([]byte, error) {
	export, err := s.OpenExport(ctx, workID, nil, formatID, nil, nil)
	return export.Body, err
}
