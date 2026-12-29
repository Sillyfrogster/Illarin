package format

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"slices"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const (
	OriginalFormatIllarin = "illarin"
	OriginalFormatV1      = "v1"
)

type ExportWork struct {
	ID         uuid.UUID
	Type       string
	Header     Header
	Parts      []part.Part
	Cover      *ExportMedia
	Images     map[uuid.UUID]ExportMedia
	Preserved  []Remainder
	Upload     []byte
	LeftOut    []Digest
	RecordedAt time.Time
}

type Digest [sha256.Size]byte

// only pictures added after the upload have an Added digest
type ExportMedia struct {
	MediaType string
	Added     Digest
	Size      int64
	URL       string
	Open      func() (io.ReadCloser, error)
}

func HeldMedia(mediaType string, data []byte) ExportMedia {
	return ExportMedia{
		MediaType: mediaType, Size: int64(len(data)),
		Open: func() (io.ReadCloser, error) { return io.NopCloser(bytes.NewReader(data)), nil },
	}
}

func (m ExportMedia) Read() ([]byte, error) {
	opened, err := m.Open()
	if err != nil {
		return nil, err
	}
	defer opened.Close()
	return io.ReadAll(opened)
}

func (a ExportWork) Element(role part.Role) (part.Part, bool) {
	for _, element := range a.Parts {
		if element.Role == role && element.Content != nil && !element.Content.Empty() {
			return element, true
		}
	}
	return part.Part{}, false
}

func (a ExportWork) Content(role part.Role) (part.Content, bool) {
	element, ok := a.Element(role)
	if !ok {
		return nil, false
	}
	return element.Content, true
}

func (a ExportWork) Text(role part.Role) string {
	content, ok := a.Content(role)
	if !ok {
		return ""
	}
	prose, isProse := content.(part.Prose)
	if !isProse {
		return ""
	}
	return prose.Text
}

var ErrExportTooLarge = errors.New("the file is too large to produce")

const MaxHeldBytes = 64 << 20

// Stream replaces Body in files too large for memory
type MainFile struct {
	Body       []byte
	Stream     func(io.Writer) error
	StreamSize int64
	MediaType  string
	Extension  string
}

func (f MainFile) Size() int64 {
	if f.Stream != nil {
		return f.StreamSize
	}
	return int64(len(f.Body))
}

func (f MainFile) Send(to io.Writer) error {
	if f.Stream != nil {
		return f.Stream(to)
	}
	_, err := to.Write(f.Body)
	return err
}

func (f MainFile) Bytes() ([]byte, error) {
	if f.Stream == nil {
		return f.Body, nil
	}
	var whole bytes.Buffer
	err := f.Stream(&whole)
	return whole.Bytes(), err
}

type Writer interface {
	Module
	Write(context.Context, ExportWork) (MainFile, error)
}

// TravelsWithOriginalFormat says whether data preserved from one original format goes into target's export, even when that format has no module left.
func (r *Registry) TravelsWithOriginalFormat(originalFormat string, target Declaration) bool {
	if slices.Contains(target.PreservesOriginalFormats, originalFormat) {
		return true
	}
	declared, known := r.Declaration(originalFormat)
	return known && declared.Preservation.Body == target.Preservation.Body &&
		slices.Equal(declared.Preservation.Container, target.Preservation.Container)
}

// Filename names a written file after its work, version and format
func Filename(name, update, label, extension string) string {
	parts := make([]string, 0, 3)
	for _, part := range []string{name, update, label} {
		if slug := filenameSlug(part); slug != "" {
			parts = append(parts, slug)
		}
	}
	if len(parts) == 0 {
		return "download" + extension
	}
	return strings.Join(parts, "-") + extension
}

func filenameSlug(text string) string {
	slug := make([]rune, 0, len(text))
	for _, letter := range strings.ToLower(text) {
		switch {
		case letter >= 'a' && letter <= 'z', letter >= '0' && letter <= '9':
			slug = append(slug, letter)
		case len(slug) > 0 && slug[len(slug)-1] != '-':
			slug = append(slug, '-')
		}
	}
	return strings.Trim(string(slug), "-")
}
