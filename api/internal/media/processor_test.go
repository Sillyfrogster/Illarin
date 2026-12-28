package media

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"hash/crc32"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"testing"
)

func TestOversizedImageRefused(t *testing.T) {
	t.Parallel()
	limits := DefaultLimits()
	_, err := NewProcessor(limits).Prepare(
		context.Background(), bytes.NewReader(pngHeader(40_000, 40_000)),
	)
	if !errors.Is(err, ErrImageTooLarge) {
		t.Fatalf("Prepare error = %v, want ErrImageTooLarge", err)
	}
}

func TestBlurredSizeHidesPicture(t *testing.T) {
	t.Parallel()
	source := image.NewRGBA(image.Rect(0, 0, 640, 320))
	for y := range 320 {
		for x := range 640 {
			if x < 320 {
				source.Set(x, y, color.Black)
			} else {
				source.Set(x, y, color.White)
			}
		}
	}
	prepared, err := NewProcessor(DefaultLimits()).Prepare(
		context.Background(), bytes.NewReader(encodePNG(t, source)),
	)
	if err != nil {
		t.Fatalf("Prepare: %v", err)
	}
	clear := sizeNamed(t, prepared.Sizes, "grid")
	blurred := sizeNamed(t, prepared.Sizes, "grid_blurred")
	if bytes.Equal(clear.Bytes, blurred.Bytes) {
		t.Fatal("blurred rendered is byte-identical to the clear rendered")
	}
	decoded, err := jpeg.Decode(bytes.NewReader(blurred.Bytes))
	if err != nil {
		t.Fatalf("decode blurred rendered: %v", err)
	}
	levels := make(map[uint32]struct{})
	for x := 240; x < 400; x++ {
		red, _, _, _ := decoded.At(x, 160).RGBA()
		levels[red] = struct{}{}
	}
	if len(levels) < 32 {
		t.Fatalf("blur transition has %d colour levels, want a smooth field rather than mosaic blocks", len(levels))
	}
}

func TestSeeThroughPictureStaysSo(t *testing.T) {
	t.Parallel()
	source := image.NewRGBA(image.Rect(0, 0, 64, 64))
	for y := range 64 {
		for x := 32; x < 64; x++ {
			source.Set(x, y, color.RGBA{R: 200, A: 255})
		}
	}
	prepared, err := NewProcessor(DefaultLimits()).Prepare(t.Context(), bytes.NewReader(encodePNG(t, source)))
	if err != nil {
		t.Fatalf("Prepare: %v", err)
	}
	shown, _, err := image.Decode(bytes.NewReader(sizeNamed(t, prepared.Sizes, "grid").Bytes))
	if err != nil {
		t.Fatalf("decode the grid size: %v", err)
	}
	_, _, _, empty := shown.At(4, 32).RGBA()
	red, _, _, solid := shown.At(60, 32).RGBA()
	if empty != 0 || solid != 0xffff || red < 0xa000 {
		t.Errorf("empty half %#x, solid half %#x with red %#x", empty, solid, red)
	}
}

func sizeNamed(t *testing.T, sizes []Rendered, name string) Rendered {
	t.Helper()
	for _, rendered := range sizes {
		if rendered.Size == name {
			return rendered
		}
	}
	t.Fatalf("rendered %q is missing", name)
	return Rendered{}
}

func encodePNG(t *testing.T, source image.Image) []byte {
	t.Helper()
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, source); err != nil {
		t.Fatalf("encode PNG: %v", err)
	}
	return encoded.Bytes()
}

func pngHeader(width, height uint32) []byte {
	var out bytes.Buffer
	out.Write([]byte("\x89PNG\r\n\x1a\n"))
	data := make([]byte, 13)
	binary.BigEndian.PutUint32(data[0:4], width)
	binary.BigEndian.PutUint32(data[4:8], height)
	data[8] = 8
	data[9] = 6
	writePNGChunk(&out, "IHDR", data)
	writePNGChunk(&out, "IEND", nil)
	return out.Bytes()
}

func writePNGChunk(out *bytes.Buffer, chunkType string, data []byte) {
	_ = binary.Write(out, binary.BigEndian, uint32(len(data)))
	out.WriteString(chunkType)
	out.Write(data)
	checksum := crc32.NewIEEE()
	_, _ = checksum.Write([]byte(chunkType))
	_, _ = checksum.Write(data)
	_ = binary.Write(out, binary.BigEndian, checksum.Sum32())
}

func TestAdultLinkCardIsBlurred(t *testing.T) {
	t.Parallel()
	source := image.NewRGBA(image.Rect(0, 0, 400, 400))
	for y := range 400 {
		for x := range 400 {
			if x < 200 {
				source.Set(x, y, color.Black)
			} else {
				source.Set(x, y, color.White)
			}
		}
	}
	encoded := encodePNG(t, source)
	processor := NewProcessor(DefaultLimits())

	clear, err := processor.ComposeLinkCard(
		context.Background(), bytes.NewReader(encoded), "og",
	)
	if err != nil {
		t.Fatalf("compose og: %v", err)
	}
	blurred, err := processor.ComposeLinkCard(
		context.Background(), bytes.NewReader(encoded), "og_blurred",
	)
	if err != nil {
		t.Fatalf("compose og_blurred: %v", err)
	}

	if blurred.Size != "og_blurred" {
		t.Fatalf("preview size = %q, want og_blurred", blurred.Size)
	}
	if bytes.Equal(clear.Bytes, blurred.Bytes) {
		t.Fatal("the blurred social preview is byte-identical to the clear one")
	}
	decoded, err := jpeg.Decode(bytes.NewReader(blurred.Bytes))
	if err != nil {
		t.Fatalf("decode preview: %v", err)
	}
	if got := decoded.Bounds().Size(); got.X != 1200 || got.Y != 630 {
		t.Fatalf("preview dimensions = %dx%d, want 1200x630", got.X, got.Y)
	}
	if _, ordinary := ImageSizeByName("og_blurred"); ordinary {
		t.Fatal("the blurred composed preview entered the ordinary size set")
	}
	if _, ok := LinkCardByName("grid"); ok {
		t.Fatal("an ordinary size was accepted as a social preview")
	}
}
