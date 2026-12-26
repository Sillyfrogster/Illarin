package download

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrFormatNotOffered = errors.New("that download is not offered for this work")

var ErrPrivatePrompts = errors.New("this work has private prompts, so only a send carries it")

var ErrExportTooLarge = errors.New("that choice of images makes a file too large to produce")

var ErrExportImageUnreadable = errors.New("an image this download needs could not be read")

// MaxExportBytes is the largest file a download may produce.
const MaxExportBytes = 64 << 20

// GallerySelection is one reader's choice of gallery images for one download.
type GallerySelection struct {
	Images []uuid.UUID
}

func (g *GallerySelection) holds(mediaID uuid.UUID) bool {
	return slices.Contains(g.Images, mediaID)
}

type Export struct {
	Body      []byte
	MediaType string
	Filename  string
	Format    string
	Record    *Record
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
}

var notePicture = regexp.MustCompile(`\]\(media:[0-9a-fA-F-]{36}`)

func (s *Service) OpenExport(
	ctx context.Context,
	workID uuid.UUID,
	viewerID *uuid.UUID,
	formatID string,
	gallery *GallerySelection,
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
	if err := private.ApplyPublishedPolicy(ctx, tx, workID, subject.parts); err != nil {
		return Export{}, err
	}
	apps, err := private.Apps(ctx, tx, workID)
	if err != nil {
		return Export{}, err
	}
	if len(apps) > 0 || private.HasPromptFragments(subject.parts) {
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
		Body: written.Body, MediaType: written.MediaType, Format: formatID,
		Filename: format.Filename(subject.name, subject.versionName(), label, written.Extension),
	}
	if subject.lifecycle == work.LifecyclePublished {
		record := newRecord(subject.workID, subject.originalFileID, subject.versionNumber, formatID, subject.ownerID, viewerID)
		export.Record = &record
	}
	return export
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
	apps, err := private.Apps(ctx, tx, workID)
	if err != nil {
		return Export{}, err
	}
	if len(apps) > 0 && !private.AllowsFormat(s.reg, apps, formatID) {
		return Export{}, ErrFormatNotOffered
	}
	if len(apps) == 0 && !owned {
		if err := private.ApplyPublishedPolicy(ctx, tx, workID, subject.parts); err != nil {
			return Export{}, err
		}
		if private.HasPromptFragments(subject.parts) {
			return Export{}, ErrPrivatePrompts
		}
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
		files = append(files, VersionFile{Format: offered.Format, Body: written.Body, Failed: failed})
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
	if len(written.Body) > MaxExportBytes {
		return format.MainFile{}, ErrExportTooLarge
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
	upload, err := s.readBlob(ctx, blobID)
	if err != nil {
		return nil, fmt.Errorf("read the upload to export: %w", err)
	}
	return upload.Data, nil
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
		select media.id, media.blob_id, blob.byte_size
		  from work_media media
		  join work_version_media kept on kept.media_id = media.id
		  join blobs blob on blob.id = media.blob_id
		 where kept.version_id = $1 and media.id = any($2)
	`, subject.version.ID, wanted)
	if err != nil {
		return nil, nil, fmt.Errorf("list the pictures to export: %w", err)
	}
	defer rows.Close()
	blobs := make(map[uuid.UUID]uuid.UUID)
	var total int64
	for rows.Next() {
		var mediaID, blobID uuid.UUID
		var size int64
		if err := rows.Scan(&mediaID, &blobID, &size); err != nil {
			return nil, nil, fmt.Errorf("read a picture to export: %w", err)
		}
		blobs[mediaID] = blobID
		total += size
	}
	if err := rows.Err(); err != nil {
		return nil, nil, fmt.Errorf("list the pictures to export: %w", err)
	}
	if total > MaxExportBytes {
		return nil, nil, ErrExportTooLarge
	}

	images := make(map[uuid.UUID]format.ExportMedia, len(blobs))
	private := subject.lifecycle == work.LifecycleDraft
	for mediaID, blobID := range blobs {
		picture, err := s.readBlob(ctx, blobID)
		if err != nil {
			return nil, nil, fmt.Errorf("%w: picture %s: %w", ErrExportImageUnreadable, mediaID, err)
		}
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

func (s *Service) readBlob(ctx context.Context, blobID uuid.UUID) (format.ExportMedia, error) {
	opened, err := s.store.Open(ctx, blobID)
	if err != nil {
		return format.ExportMedia{}, err
	}
	data, readErr := io.ReadAll(opened)
	closeErr := opened.Close()
	if readErr != nil {
		return format.ExportMedia{}, readErr
	}
	if closeErr != nil {
		return format.ExportMedia{}, closeErr
	}
	return format.ExportMedia{MediaType: http.DetectContentType(data), Data: data}, nil
}
