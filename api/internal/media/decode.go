package media

import (
	"bytes"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"net/http"
	"slices"
	"sync"

	_ "github.com/gen2brain/avif"
	_ "golang.org/x/image/webp"
)

const AVIF = "image/avif"

var avifTurn sync.Mutex

// opening an AVIF takes about 25 MB of memory for each megapixel
func Decode(encoded []byte) (image.Image, error) {
	if isAVIF(encoded) {
		avifTurn.Lock()
		defer avifTurn.Unlock()
	}
	decoded, _, err := image.Decode(bytes.NewReader(encoded))
	return decoded, err
}

// http.DetectContentType doesn't know AVIF
func TypeOf(start []byte) string {
	if isAVIF(start) {
		return AVIF
	}
	return http.DetectContentType(start)
}

func IsPicture(start []byte) bool {
	return slices.Contains([]string{"image/png", "image/jpeg", "image/gif", "image/webp", AVIF}, TypeOf(start))
}

func isAVIF(start []byte) bool {
	return len(start) >= 12 && (string(start[4:12]) == "ftypavif" || string(start[4:12]) == "ftypavis")
}
