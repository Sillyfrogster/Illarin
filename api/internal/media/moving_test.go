package media

import (
	"bytes"
	"image"
	"image/color"
	"image/gif"
	"testing"
)

func TestMovingDropsHiddenText(t *testing.T) {
	t.Parallel()
	frames := &gif.GIF{}
	for _, shade := range []color.Color{color.Black, color.White} {
		frames.Image = append(frames.Image, image.NewPaletted(image.Rect(0, 0, 8, 8), color.Palette{shade}))
		frames.Delay = append(frames.Delay, 7)
	}
	var encoded bytes.Buffer
	if err := gif.EncodeAll(&encoded, frames); err != nil {
		t.Fatal(err)
	}
	whole := encoded.Bytes()
	secret := append([]byte{gifExtension, 0xfe, 6}, "secret\x00"...)
	withText := append(append(bytes.Clone(whole[:len(whole)-1]), secret...), gifEnd)
	withText = append(withText, "after the end"...)

	copied, count, err := copyFrames(bytes.NewReader(withText))
	if err != nil || count != 2 {
		t.Fatalf("copied %d frames: %v", count, err)
	}
	if !bytes.Equal(copied, whole) {
		t.Fatalf("the copy differs from the GIF without text")
	}
}
