package character

import (
	"bytes"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	"image/png"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	_ "golang.org/x/image/webp"
)

// SillyTavern rejects moving covers
const (
	coverEntry       = "assets/icon/image/main.png"
	stillCoverEntry  = "assets/sillytavern/main.png"
	movingCoverName  = "moving"
	pngMediaType     = "image/png"
	animationControl = "acTL"
)

func pngCover(cover *format.ExportMedia) []byte {
	if cover == nil {
		return nil
	}
	if bytes.HasPrefix(cover.Data, pngSignature) {
		return cover.Data
	}
	picture, _, err := image.Decode(bytes.NewReader(cover.Data))
	if err != nil {
		return nil
	}
	var encoded bytes.Buffer
	if png.Encode(&encoded, picture) != nil {
		return nil
	}
	return encoded.Bytes()
}

func stillPicture(source []byte) ([]byte, bool) {
	var still bytes.Buffer
	still.Write(pngSignature)
	moving := false
	err := visitPNGChunks(source, func(chunkType string, _, raw []byte) error {
		switch chunkType {
		case animationControl:
			moving = true
		case "fcTL", "fdAT":
		default:
			still.Write(raw)
		}
		return nil
	})
	return still.Bytes(), moving && err == nil
}

func hasStillCover(file format.Inspection) bool {
	_, still := archivedImage(file, stillCoverEntry)
	_, moving := archivedImage(file, coverEntry)
	return still && moving
}
