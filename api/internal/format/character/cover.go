package character

import (
	"bytes"
	"fmt"
	"image"
	"image/draw"
	"image/png"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
)

// SillyTavern rejects moving covers
const (
	coverEntry       = "assets/icon/image/main.png"
	stillCoverEntry  = "assets/sillytavern/main.png"
	movingCoverName  = "moving"
	pngMediaType     = "image/png"
	animationControl = "acTL"
)

func pngCover(cover *format.ExportMedia) ([]byte, error) {
	if cover == nil {
		return nil, nil
	}
	data, err := cover.Read()
	if err != nil {
		return nil, fmt.Errorf("read the cover: %w", err)
	}
	if bytes.HasPrefix(data, pngSignature) {
		return data, nil
	}
	picture, err := media.Decode(data)
	if err != nil {
		return nil, nil
	}
	var encoded bytes.Buffer
	if png.Encode(&encoded, eightBit(picture)) != nil {
		return nil, nil
	}
	return encoded.Bytes(), nil
}

// png.Encode writes JPEG, WebP and 10-bit AVIF pixels as 16-bit color
func eightBit(picture image.Image) image.Image {
	switch picture.(type) {
	case *image.YCbCr, *image.NYCbCrA, *image.CMYK, *image.RGBA64:
		plain := image.NewNRGBA(picture.Bounds())
		draw.Draw(plain, plain.Bounds(), picture, plain.Bounds().Min, draw.Src)
		return plain
	}
	return picture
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
