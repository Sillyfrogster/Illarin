package block

import (
	"encoding/base64"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/google/uuid"
)

// FileAddress is where the fonts and pictures inside a theme are served, followed by the file's id
const FileAddress = "/media/files/"

var (
	embeddedFile  = regexp.MustCompile(`data:((?:font|image|application)/[A-Za-z0-9.+-]+)(?:;[A-Za-z0-9=._-]+)*;base64,[A-Za-z0-9+/]{200,}={0,2}`)
	addressedFile = regexp.MustCompile(`/media/files/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})#\d+-(data:[^,\s"')]*;base64,)`)
)

// TakeFiles leaves each file's length and prefix in its address, so PutFiles restores the exact text
func (s StylesheetSet) TakeFiles(store func(mediaType string, data []byte) (uuid.UUID, error)) (StylesheetSet, error) {
	taken := s
	taken.Stylesheets = slices.Clone(s.Stylesheets)
	taken.Files = slices.Clone(s.Files)
	var err error
	if taken.Global, err = takeFromText(s.Global, store); err != nil {
		return StylesheetSet{}, err
	}
	for i := range taken.Stylesheets {
		if taken.Stylesheets[i].CSS, err = takeFromText(taken.Stylesheets[i].CSS, store); err != nil {
			return StylesheetSet{}, err
		}
	}
	for i := range taken.Files {
		file := &taken.Files[i]
		if len(file.Data) == 0 {
			continue
		}
		mediaType := file.MediaType
		if mediaType == "" {
			mediaType = "application/octet-stream"
		}
		if file.File, err = store(mediaType, file.Data); err != nil {
			return StylesheetSet{}, err
		}
		file.Bytes, file.Data = int64(len(file.Data)), nil
	}
	return taken, nil
}

// PutFiles leaves an address alone when open says the file is not this work's
func (s StylesheetSet) PutFiles(open func(uuid.UUID) ([]byte, bool, error)) (StylesheetSet, error) {
	whole := s
	whole.Stylesheets = slices.Clone(s.Stylesheets)
	whole.Files = slices.Clone(s.Files)
	var err error
	if whole.Global, err = putInText(s.Global, open); err != nil {
		return StylesheetSet{}, err
	}
	for i := range whole.Stylesheets {
		if whole.Stylesheets[i].CSS, err = putInText(whole.Stylesheets[i].CSS, open); err != nil {
			return StylesheetSet{}, err
		}
	}
	for i := range whole.Files {
		file := &whole.Files[i]
		if file.File == uuid.Nil {
			continue
		}
		data, held, err := open(file.File)
		if err != nil {
			return StylesheetSet{}, err
		}
		if held {
			file.Data, file.File, file.Bytes = data, uuid.Nil, 0
		}
	}
	return whole, nil
}

func takeFromText(css string, store func(string, []byte) (uuid.UUID, error)) (string, error) {
	var written strings.Builder
	from := 0
	for _, found := range embeddedFile.FindAllStringSubmatchIndex(css, -1) {
		if found[1] < len(css) && !strings.ContainsRune("\"') \t\r\n", rune(css[found[1]])) {
			continue
		}
		start := found[0] + strings.Index(css[found[0]:found[1]], ";base64,") + len(";base64,")
		data, err := base64.StdEncoding.Strict().DecodeString(css[start:found[1]])
		if err != nil {
			continue
		}
		id, err := store(strings.ToLower(css[found[2]:found[3]]), data)
		if err != nil {
			return "", err
		}
		written.WriteString(css[from:found[0]])
		fmt.Fprintf(&written, "%s%s#%d-%s", FileAddress, id, found[1]-found[0], css[found[0]:start])
		from = found[1]
	}
	if from == 0 {
		return css, nil
	}
	written.WriteString(css[from:])
	return written.String(), nil
}

func putInText(css string, open func(uuid.UUID) ([]byte, bool, error)) (string, error) {
	var written strings.Builder
	from := 0
	for _, found := range addressedFile.FindAllStringSubmatchIndex(css, -1) {
		data, held, err := open(uuid.MustParse(css[found[2]:found[3]]))
		if err != nil {
			return "", err
		}
		if !held {
			continue
		}
		written.WriteString(css[from:found[0]])
		written.WriteString(css[found[4]:found[5]])
		written.WriteString(base64.StdEncoding.EncodeToString(data))
		from = found[1]
	}
	if from == 0 {
		return css, nil
	}
	written.WriteString(css[from:])
	return written.String(), nil
}

func FileIDs(content Content) []uuid.UUID {
	ids := []uuid.UUID{}
	styles, ok := content.(StylesheetSet)
	if !ok {
		return ids
	}
	texts := []string{styles.Global}
	for _, sheet := range styles.Stylesheets {
		texts = append(texts, sheet.CSS)
	}
	for _, text := range texts {
		for _, found := range addressedFile.FindAllStringSubmatch(text, -1) {
			ids = append(ids, uuid.MustParse(found[1]))
		}
	}
	for _, file := range styles.Files {
		if file.File != uuid.Nil {
			ids = append(ids, file.File)
		}
	}
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	return slices.Compact(ids)
}
