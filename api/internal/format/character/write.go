package character

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"hash/crc32"
	"io"
	"path"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/book"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
)

const (
	v2SpecVersion  = "2.0"
	v3SpecVersion  = "3.0"
	defaultFileURI = "ccdefault:"
)

var v3OnlyKeys = []string{
	"assets", "nickname", "group_only_greetings", "creation_date",
	"modification_date", "source", "creator_notes_multilingual",
}

func (CCv2Module) Write(_ context.Context, work format.ExportWork) (format.MainFile, error) {
	return writeCard(work, V2)
}

func (CCv3Module) Write(_ context.Context, work format.ExportWork) (format.MainFile, error) {
	return writeCard(work, V3)
}

func (CharXModule) Write(_ context.Context, work format.ExportWork) (format.MainFile, error) {
	return writeCharX(work)
}

func writeCard(work format.ExportWork, formatID string) (format.MainFile, error) {
	picture, err := pngCover(work.Cover)
	if err != nil {
		return format.MainFile{}, err
	}
	body := cardFields(work, formatID)
	if formatID != V2 {
		if body["assets"], err = inlineFiles(work, picture != nil); err != nil {
			return format.MainFile{}, err
		}
	}
	restorePreserved(body, work.Preserved)
	if formatID == V2 {
		for _, key := range v3OnlyKeys {
			delete(body, key)
		}
	}
	card, err := marshalCard(formatID, body)
	if err != nil {
		return format.MainFile{}, err
	}
	copies := []cardCopy{{keyword: chunkName(formatID), card: card}}
	if formatID != V2 {
		fallback, err := marshalCard(V2, olderShape(body))
		if err != nil {
			return format.MainFile{}, err
		}
		copies = append(copies, cardCopy{keyword: chunkName(V2), card: fallback})
	}
	if picture == nil {
		if formatID != V2 {
			card, err = withLegacyFields(card, body)
			if err != nil {
				return format.MainFile{}, err
			}
		}
		return format.MainFile{Body: card, MediaType: "application/json", Extension: ".json"}, nil
	}
	written, err := embedCardsInPNG(picture, copies)
	if err != nil {
		return format.MainFile{}, err
	}
	return format.MainFile{Body: written, MediaType: "image/png", Extension: ".png"}, nil
}

func olderShape(body map[string]json.RawMessage) map[string]json.RawMessage {
	older := make(map[string]json.RawMessage, len(body))
	for key, value := range body {
		if !slices.Contains(v3OnlyKeys, key) {
			older[key] = value
		}
	}
	return older
}

var legacyFields = []string{
	"name", "description", "personality", "scenario", "first_mes", "mes_example",
}

func withLegacyFields(card []byte, body map[string]json.RawMessage) ([]byte, error) {
	var document map[string]json.RawMessage
	if err := json.Unmarshal(card, &document); err != nil {
		return nil, fmt.Errorf("read the written card: %w", err)
	}
	for _, field := range legacyFields {
		if value, written := body[field]; written {
			document[field] = value
		}
	}
	written, err := json.Marshal(document)
	if err != nil {
		return nil, fmt.Errorf("write the card: %w", err)
	}
	return written, nil
}

func writeCharX(work format.ExportWork) (format.MainFile, error) {
	body := cardFields(work, CharX)
	members, leftOut := archivedMemberFiles(work)
	files, records, err := archivedFiles(work, members)
	if err != nil {
		return format.MainFile{}, err
	}
	looks, lookFiles := writtenLooks(work, files, members)
	files = append(files, lookFiles...)
	if held, needed := writtenModules(records, work, leftOut, looks, members); needed {
		files = append(files, held)
	}
	members = slices.DeleteFunc(members, func(member archivedFile) bool {
		return slices.ContainsFunc(files, func(file archivedFile) bool { return file.path == member.path })
	})
	files = append(files, members...)
	body["assets"] = keys.Must(slices.Concat(listedRecords(records), keptRecords(work, slices.Concat(members, lookFiles))))
	restorePreserved(body, work.Preserved)
	card, err := marshalCard(V3, body)
	if err != nil {
		return format.MainFile{}, err
	}

	files = append([]archivedFile{heldFile(cardEntry, card)}, files...)
	blank := slices.Clone(files)
	for i, file := range blank {
		if file.method == zip.Store {
			blank[i].media.Open = blankFile(file.media.Size)
		}
	}
	var size byteCounter
	if err := writeArchive(&size, blank); err != nil {
		return format.MainFile{}, err
	}
	return format.MainFile{
		Stream:     func(to io.Writer) error { return writeArchive(to, files) },
		StreamSize: int64(size), MediaType: "application/zip", Extension: ".charx",
	}, nil
}

type byteCounter int64

func (c *byteCounter) Write(p []byte) (int, error) {
	*c += byteCounter(len(p))
	return len(p), nil
}

type zeros struct{}

func (zeros) Read(p []byte) (int, error) {
	clear(p)
	return len(p), nil
}

// an uncompressed entry takes the same space whatever its bytes are
func blankFile(size int64) func() (io.ReadCloser, error) {
	return func() (io.ReadCloser, error) { return io.NopCloser(io.LimitReader(zeros{}, size)), nil }
}

func writeArchive(to io.Writer, files []archivedFile) error {
	archive := zip.NewWriter(to)
	for _, file := range files {
		if err := writeArchiveFile(archive, file); err != nil {
			return err
		}
	}
	if err := archive.Close(); err != nil {
		return fmt.Errorf("close CharX: %w", err)
	}
	return nil
}

func archivedMemberFiles(work format.ExportWork) ([]archivedFile, map[string]bool) {
	unwanted := make(map[format.Digest]bool)
	for _, digest := range work.LeftOut {
		unwanted[digest] = true
	}
	for _, picture := range work.Images {
		delete(unwanted, picture.Added)
	}
	taken := map[string]bool{cardEntry: true}
	leftOut := make(map[string]bool)
	given := make([]archivedFile, 0, len(work.Preserved))
	for _, row := range work.Preserved {
		name, archived := ArchivedMemberName(row.Namespace)
		if !archived || taken[name] {
			continue
		}
		data, readable := ArchivedMember(row.Payload)
		if !readable {
			continue
		}
		file := heldFile(name, data)
		if unwanted[file.digest] {
			leftOut[archivePath(name)] = true
			continue
		}
		taken[name] = true
		given = append(given, file)
	}
	return given, leftOut
}

func listedRecords(records []cardFileRecord) []json.RawMessage {
	listed := make([]json.RawMessage, 0, len(records))
	for _, record := range records {
		listed = append(listed, keys.Must(record))
	}
	return listed
}

// keptRecords lists the card's own records for the files given back untouched and for pictures held elsewhere.
func keptRecords(work format.ExportWork, members []archivedFile) []json.RawMessage {
	given := make(map[string]archivedFile, len(members))
	for _, member := range members {
		given[member.path] = member
	}
	listed := make(map[string]bool)
	original := cardRecords(work.Preserved)
	kept := make([]json.RawMessage, 0, len(original))
	for _, raw := range original {
		var record cardFileRecord
		if json.Unmarshal(raw, &record) != nil || record.URI == defaultFileURI {
			continue
		}
		if work.Cover != nil && record.Type == iconFileType && record.Name == mainIconFileName {
			continue
		}
		if entry, embedded := strings.CutPrefix(record.URI, embeddedPrefix); embedded {
			member, held := given[entry]
			if !held {
				continue
			}
			listed[entry] = true
			if member.inGallery != nil && member.inGallery.typed {
				fields := keys.Object(raw)
				fields["name"] = keys.Must(member.inGallery.name)
				raw = keys.Must(fields)
			}
		}
		kept = append(kept, raw)
	}
	for _, member := range members {
		if member.inGallery != nil && !listed[member.path] {
			kept = append(kept, keys.Must(cardFileRecord{
				Type: member.inGallery.workType, URI: embeddedPrefix + member.path,
				Name: member.inGallery.name, Ext: mediaExtension(member.inGallery.media.MediaType),
			}))
		}
	}
	return kept
}

func cardRecords(preserved []format.Remainder) []json.RawMessage {
	var records []json.RawMessage
	for _, row := range preserved {
		if row.Owner == format.OwnerWork && row.Namespace == cardNamespace {
			_ = json.Unmarshal(keys.Object(row.Payload)["assets"], &records)
		}
	}
	return records
}

func galleryTypes(preserved []format.Remainder) map[string]string {
	types := make(map[string]string)
	for _, raw := range cardRecords(preserved) {
		var record cardFile
		if json.Unmarshal(raw, &record) != nil {
			continue
		}
		if role, shown := cardFileRole(record); shown && role == media.Gallery {
			types[record.Name] = record.Type
		}
	}
	return types
}

func writeArchiveFile(archive *zip.Writer, file archivedFile) error {
	destination, err := archive.CreateHeader(&zip.FileHeader{Name: file.path, Method: file.method})
	if err != nil {
		return fmt.Errorf("create CharX entry %q: %w", file.path, err)
	}
	source, err := file.media.Open()
	if err != nil {
		return fmt.Errorf("open CharX entry %q: %w", file.path, err)
	}
	defer source.Close()
	if _, err := io.Copy(destination, source); err != nil {
		return fmt.Errorf("write CharX entry %q: %w", file.path, err)
	}
	return nil
}

func marshalCard(formatID string, body map[string]json.RawMessage) ([]byte, error) {
	data, err := json.Marshal(body)
	if err != nil {
		return nil, fmt.Errorf("write the card body: %w", err)
	}
	version := v3SpecVersion
	if formatID == V2 {
		version = v2SpecVersion
	}
	card, err := json.Marshal(map[string]json.RawMessage{
		"spec":         keys.Must(formatID),
		"spec_version": keys.Must(version),
		"data":         data,
	})
	if err != nil {
		return nil, fmt.Errorf("write the card: %w", err)
	}
	return card, nil
}

func chunkName(formatID string) string {
	if formatID == V2 {
		return "chara"
	}
	return "ccv3"
}

func cardFields(
	work format.ExportWork,
	formatID string,
) map[string]json.RawMessage {
	greetings := textItems(work, part.RoleGreetings)
	first := ""
	if len(greetings) > 0 {
		first = greetings[0].Text
	}
	body := map[string]json.RawMessage{
		"name":                      keys.Must(work.Header.Name),
		"description":               keys.Must(work.Text(part.RoleDescription)),
		"personality":               keys.Must(work.Text(part.RolePersonality)),
		"scenario":                  keys.Must(work.Text(part.RoleScenario)),
		"first_mes":                 keys.Must(first),
		"alternate_greetings":       keys.Must(textsOf(greetings[min(1, len(greetings)):])),
		"mes_example":               keys.Must(dialogueText(work)),
		"system_prompt":             keys.Must(work.Text(part.RoleSystemPrompt)),
		"post_history_instructions": keys.Must(work.Text(part.RolePostHistoryInstructions)),
		"creator_notes":             keys.Must(work.Text(part.RoleCreatorNotes)),
		"creator":                   keys.Must(work.Header.CreditedAuthor),
		"character_version":         keys.Must(work.Header.WorkVersion),
	}
	if formatID != V2 {
		body["nickname"] = keys.Must(work.Header.Nickname)
		body["group_only_greetings"] = keys.Must(
			textsOf(textItems(work, part.RoleGroupGreetings)),
		)
	}
	if entries := book.Entries(work); len(entries) > 0 {
		body[bookKey] = keys.Must(map[string]any{
			"entries": book.Write(book.Card, entries, keptEntries(work.Preserved)),
		})
	}
	if extensions := writtenExtensions(work, formatID); len(extensions) > 0 {
		body[extensionsKey] = keys.Must(extensions)
	}
	return body
}

func textItems(work format.ExportWork, role part.Role) []part.TextItem {
	content, ok := work.Content(role)
	if !ok {
		return nil
	}
	set, isSet := content.(part.TextSet)
	if !isSet {
		return nil
	}
	return set.Texts
}

func textsOf(items []part.TextItem) []string {
	texts := make([]string, 0, len(items))
	for _, item := range items {
		texts = append(texts, item.Text)
	}
	return texts
}

type cardFileRecord struct {
	Type string `json:"type"`
	URI  string `json:"uri"`
	Name string `json:"name"`
	Ext  string `json:"ext"`
}

type archivedFile struct {
	path      string
	method    uint16
	media     format.ExportMedia
	digest    format.Digest
	inGallery *exportedPicture
}

func heldFile(name string, data []byte) archivedFile {
	return archivedFile{path: name, method: zip.Deflate, media: format.HeldMedia("", data), digest: sha256.Sum256(data)}
}

func inlineFiles(work format.ExportWork, embedded bool) (json.RawMessage, error) {
	records := make([]cardFileRecord, 0)
	var total int64
	for _, picture := range exportedPictures(work) {
		record := cardFileRecord{Type: picture.workType, Name: picture.name}
		if picture.workType == iconFileType && embedded {
			record.URI, record.Ext = defaultFileURI, mediaExtension(pngMediaType)
		} else {
			if total += picture.media.Size; total > format.MaxHeldBytes {
				return nil, format.ErrExportTooLarge
			}
			data, err := picture.media.Read()
			if err != nil {
				return nil, fmt.Errorf("read the picture %q: %w", picture.name, err)
			}
			record.URI = dataURI(picture.media.MediaType, data)
			record.Ext = mediaExtension(picture.media.MediaType)
		}
		records = append(records, record)
	}
	return keys.Must(slices.Concat(listedRecords(records), keptRecords(work, nil))), nil
}

func coverPath(cover format.ExportMedia) string {
	return path.Join(archiveFolder(iconFileType), "main."+mediaExtension(cover.MediaType))
}

// a picture added from the archive is written once, at its own path
func archivedFiles(work format.ExportWork, members []archivedFile) ([]archivedFile, []cardFileRecord, error) {
	files := make([]archivedFile, 0)
	records := make([]cardFileRecord, 0)
	taken := make(map[string]bool)
	written := make(map[string]bool)
	for _, member := range members {
		taken[member.path] = true
	}
	for index, picture := range exportedPictures(work) {
		at := slices.IndexFunc(members, func(member archivedFile) bool {
			return picture.isGallery && member.digest == picture.media.Added && !written[member.path]
		})
		if at >= 0 {
			if members[at].inGallery == nil {
				members[at].inGallery = &picture
			}
			continue
		}
		extension := mediaExtension(picture.media.MediaType)
		entry := coverPath(picture.media)
		if picture.workType != iconFileType {
			folder := archiveFolder(picture.workType)
			entry = path.Join(folder, fmt.Sprintf("%d.%s", index+1, extension))
			for next := 2; taken[entry]; next++ {
				entry = path.Join(folder, fmt.Sprintf("%d-%d.%s", index+1, next, extension))
			}
		}
		taken[entry], written[entry] = true, true
		if entry == coverEntry {
			data, err := picture.media.Read()
			if err != nil {
				return nil, nil, fmt.Errorf("read the cover: %w", err)
			}
			if still, moving := stillPicture(data); moving {
				written[stillCoverEntry] = true
				files = append(files, heldFile(stillCoverEntry, still))
				records = append(records, cardFileRecord{
					Type: iconFileType, URI: embeddedPrefix + stillCoverEntry,
					Name: mainIconFileName, Ext: extension,
				})
				picture.name = movingCoverName
			}
		}
		files = append(files, archivedFile{path: entry, method: zip.Store, media: picture.media})
		records = append(records, cardFileRecord{
			Type: picture.workType, URI: embeddedPrefix + entry,
			Name: picture.name, Ext: extension,
		})
	}
	return files, records, nil
}

const (
	iconFileType        = "icon"
	emotionFileType     = "emotion"
	galleryFileType     = "x_gallery"
	mainIconFileName    = "main"
	fallbackPictureName = "image"
)

// archiveFolder puts each picture where the apps that read a CharX look for it.
func archiveFolder(workType string) string {
	switch workType {
	case iconFileType:
		return "assets/icon/image"
	case emotionFileType:
		return "assets/emotion/image"
	default:
		return "assets/other/image"
	}
}

type exportedPicture struct {
	workType  string
	name      string
	media     format.ExportMedia
	isGallery bool
	typed     bool
}

func exportedPictures(work format.ExportWork) []exportedPicture {
	pictures := make([]exportedPicture, 0)
	if work.Cover != nil {
		pictures = append(pictures, exportedPicture{
			workType: iconFileType, name: mainIconFileName, media: *work.Cover,
		})
	}
	types := galleryTypes(work.Preserved)
	for _, role := range []struct {
		role     part.Role
		workType string
	}{
		{part.RoleExpressions, emotionFileType},
		{part.RoleGallery, galleryFileType},
	} {
		for _, element := range work.Parts {
			if element.Role != role.role {
				continue
			}
			set, isSet := element.Content.(part.ImageSet)
			if !isSet {
				continue
			}
			for index, image := range set.Images {
				found, held := work.Images[image.MediaID]
				if !held {
					continue
				}
				workType := role.workType
				if own := types[image.Name]; own != "" && workType == galleryFileType {
					workType = own
				}
				pictures = append(pictures, exportedPicture{
					workType:  workType,
					name:      pictureName(image.Name, index),
					media:     found,
					isGallery: role.role == part.RoleGallery,
					typed:     image.Name != "",
				})
			}
		}
	}
	return pictures
}

func pictureName(name string, index int) string {
	if name != "" {
		return name
	}
	return fmt.Sprintf("%s-%d", fallbackPictureName, index+1)
}

func dataURI(mediaType string, data []byte) string {
	if mediaType == "" {
		mediaType = "application/octet-stream"
	}
	return "data:" + mediaType + ";base64," + base64.StdEncoding.EncodeToString(data)
}

func mediaExtension(mediaType string) string {
	switch mediaType {
	case pngMediaType:
		return "png"
	case "image/jpeg":
		return "jpg"
	case "image/webp":
		return "webp"
	case "image/gif":
		return "gif"
	case media.AVIF:
		return "avif"
	default:
		return "bin"
	}
}

var pngSignature = []byte("\x89PNG\r\n\x1a\n")

type cardCopy struct {
	keyword string
	card    []byte
}

func embedCardsInPNG(source []byte, copies []cardCopy) ([]byte, error) {
	if !bytes.HasPrefix(source, pngSignature) {
		return nil, errors.New("the work's picture is not a PNG")
	}
	var output bytes.Buffer
	output.Write(source[:8])
	inserted := false
	err := visitPNGChunks(source, func(chunkType string, data, raw []byte) error {
		if chunkType == "IEND" && !inserted {
			for _, copied := range copies {
				encoded := base64.StdEncoding.EncodeToString(copied.card)
				output.Write(makePNGChunk("tEXt", slices.Concat(
					[]byte(copied.keyword), []byte{0}, []byte(encoded),
				)))
			}
			inserted = true
		}
		if !isCardChunk(chunkType, data) {
			output.Write(raw)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	if !inserted {
		return nil, errors.New("the work's picture has no IEND chunk")
	}
	return output.Bytes(), nil
}

func isCardChunk(chunkType string, data []byte) bool {
	if chunkType != "tEXt" {
		return false
	}
	keyword, _, found := bytes.Cut(data, []byte{0})
	return found && (string(keyword) == "chara" || string(keyword) == "ccv3")
}

func makePNGChunk(chunkType string, data []byte) []byte {
	chunk := make([]byte, 12+len(data))
	binary.BigEndian.PutUint32(chunk[:4], uint32(len(data)))
	copy(chunk[4:8], chunkType)
	copy(chunk[8:], data)
	binary.BigEndian.PutUint32(chunk[8+len(data):], crc32.ChecksumIEEE(chunk[4:8+len(data)]))
	return chunk
}

func visitPNGChunks(source []byte, visit func(chunkType string, data, raw []byte) error) error {
	if !bytes.HasPrefix(source, pngSignature) {
		return errors.New("file is not a PNG")
	}
	for offset := 8; offset < len(source); {
		if offset+12 > len(source) {
			return fmt.Errorf("PNG chunk at byte %d is truncated", offset)
		}
		length := int(binary.BigEndian.Uint32(source[offset : offset+4]))
		end := offset + 12 + length
		if length < 0 || end < offset || end > len(source) {
			return fmt.Errorf("PNG chunk at byte %d exceeds the file", offset)
		}
		if err := visit(
			string(source[offset+4:offset+8]),
			source[offset+8:offset+8+length],
			source[offset:end],
		); err != nil {
			return err
		}
		offset = end
	}
	return nil
}
