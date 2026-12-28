package media

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/color"
	_ "image/gif"
	"image/jpeg"
	_ "image/png"
	"io"
	"math"

	"github.com/gen2brain/webp"
	"golang.org/x/image/draw"
)

var (
	ErrImageTooLarge    = errors.New("image dimensions exceed the safety limit")
	ErrUnsupportedImage = errors.New("image is not a supported raster format")
	ErrUnknownImageSize = errors.New("unknown media size")
)

// ImageSizeVersion goes up when the pictures themselves change, so browsers fetch them again
const ImageSizeVersion uint32 = 3

const (
	jpegQuality = 85
	webpQuality = 85
)

// KnownVersion accepts older versions too, because downloaded files hold those addresses
func KnownVersion(version uint32) bool {
	return version >= 1 && version <= ImageSizeVersion
}

type Limits struct {
	MaxDimension int
	MaxPixels    int64
}

func DefaultLimits() Limits {
	return Limits{MaxDimension: 16_384, MaxPixels: 40_000_000}
}

type ImageSize struct {
	Name      string
	MaxWidth  int
	MaxHeight int
	Blurred   bool
}

var imageSizes = []ImageSize{
	{Name: "grid", MaxWidth: 640, MaxHeight: 640},
	{Name: "grid_blurred", MaxWidth: 640, MaxHeight: 640, Blurred: true},
	{Name: "medium", MaxWidth: 1200, MaxHeight: 1200},
	{Name: "medium_blurred", MaxWidth: 1200, MaxHeight: 1200, Blurred: true},
	{Name: "detail", MaxWidth: 1600, MaxHeight: 1600},
	{Name: "detail_blurred", MaxWidth: 1600, MaxHeight: 1600, Blurred: true},
	{Name: "thumb", MaxWidth: 160, MaxHeight: 160},
	{Name: "thumb_blurred", MaxWidth: 160, MaxHeight: 160, Blurred: true},
}

var linkCards = []ImageSize{
	{Name: "og", MaxWidth: 1200, MaxHeight: 630},
	{Name: "og_blurred", MaxWidth: 1200, MaxHeight: 630, Blurred: true},
}

var previewField = color.RGBA{R: 0x05, G: 0x05, B: 0x05, A: 0xff}

func LinkCardByName(name string) (ImageSize, bool) {
	for _, preview := range linkCards {
		if preview.Name == name {
			return preview, true
		}
	}
	return ImageSize{}, false
}

func ImageSizeByName(name string) (ImageSize, bool) {
	for _, size := range imageSizes {
		if size.Name == name {
			return size, true
		}
	}
	return ImageSize{}, false
}

type Rendered struct {
	Size  string
	Bytes []byte
}

type Prepared struct {
	Width  int
	Height int
	Tint   string
	Sizes  []Rendered
	Moves  bool
	bytes  int
}

func (p Prepared) FitToMove() error {
	if p.Moves && (p.bytes > maxMovingBytes || max(p.Width, p.Height) > maxMovingSide) {
		return ErrTooHeavyToMove
	}
	return nil
}

type Processor struct {
	limits Limits
}

func NewProcessor(limits Limits) *Processor {
	return &Processor{limits: limits}
}

func (p *Processor) Prepare(ctx context.Context, source io.Reader) (Prepared, error) {
	encoded, err := io.ReadAll(source)
	if err != nil {
		return Prepared{}, fmt.Errorf("read image: %w", err)
	}
	decoded, width, height, err := p.decode(ctx, bytes.NewReader(encoded))
	if err != nil {
		return Prepared{}, err
	}
	frames := 1
	if isGIF(encoded) {
		if _, frames, err = copyFrames(bytes.NewReader(encoded)); err != nil {
			frames = 1
		}
	}
	prepared := Prepared{
		Moves:  frames > 1,
		bytes:  len(encoded),
		Width:  width,
		Height: height,
		Tint:   Tint(decoded),
		Sizes:  make([]Rendered, 0, len(imageSizes)),
	}
	for _, size := range imageSizes {
		if err := ctx.Err(); err != nil {
			return Prepared{}, err
		}
		rendered, err := p.render(decoded, size)
		if err != nil {
			return Prepared{}, fmt.Errorf("render %s size: %w", size.Name, err)
		}
		prepared.Sizes = append(prepared.Sizes, rendered)
	}
	return prepared, nil
}

func (p *Processor) Render(ctx context.Context, source io.Reader, name string) (Rendered, error) {
	size, ok := ImageSizeByName(name)
	if !ok {
		return Rendered{}, ErrUnknownImageSize
	}
	decoded, _, _, err := p.decode(ctx, source)
	if err != nil {
		return Rendered{}, err
	}
	if err := ctx.Err(); err != nil {
		return Rendered{}, err
	}
	return p.render(decoded, size)
}

func (p *Processor) ComposeLinkCard(
	ctx context.Context,
	source io.Reader,
	name string,
) (Rendered, error) {
	preview, ok := LinkCardByName(name)
	if !ok {
		return Rendered{}, ErrUnknownImageSize
	}
	decoded, _, _, err := p.decode(ctx, source)
	if err != nil {
		return Rendered{}, err
	}
	if err := ctx.Err(); err != nil {
		return Rendered{}, err
	}
	canvas := image.NewRGBA(image.Rect(0, 0, preview.MaxWidth, preview.MaxHeight))
	draw.Draw(canvas, canvas.Bounds(), &image.Uniform{C: previewField}, image.Point{}, draw.Src)
	if preview.Blurred {
		decoded = obscure(decoded)
	}
	sourceSize := decoded.Bounds().Size()
	width, height := boundedSize(sourceSize.X, sourceSize.Y, preview.MaxWidth, preview.MaxHeight)
	left := (preview.MaxWidth - width) / 2
	top := (preview.MaxHeight - height) / 2
	draw.CatmullRom.Scale(
		canvas, image.Rect(left, top, left+width, top+height),
		decoded, decoded.Bounds(), draw.Over, nil,
	)
	return encode(canvas, preview.Name)
}

func (p *Processor) decode(ctx context.Context, source io.Reader) (image.Image, int, int, error) {
	if err := ctx.Err(); err != nil {
		return nil, 0, 0, err
	}
	encoded, err := io.ReadAll(source)
	if err != nil {
		return nil, 0, 0, fmt.Errorf("read image: %w", err)
	}
	config, _, err := image.DecodeConfig(bytes.NewReader(encoded))
	if err != nil {
		return nil, 0, 0, fmt.Errorf("read image dimensions: %w", ErrUnsupportedImage)
	}
	if err := p.checkDimensions(config.Width, config.Height); err != nil {
		return nil, 0, 0, err
	}
	if err := ctx.Err(); err != nil {
		return nil, 0, 0, err
	}
	decoded, _, err := image.Decode(bytes.NewReader(encoded))
	if err != nil {
		return nil, 0, 0, fmt.Errorf("decode image: %w", ErrUnsupportedImage)
	}
	size := decoded.Bounds().Size()
	if size.X != config.Width || size.Y != config.Height {
		return nil, 0, 0, fmt.Errorf("decoded dimensions changed from %dx%d to %dx%d: %w",
			config.Width, config.Height, size.X, size.Y, ErrUnsupportedImage)
	}
	return decoded, config.Width, config.Height, nil
}

func (p *Processor) checkDimensions(width, height int) error {
	if width <= 0 || height <= 0 || width > p.limits.MaxDimension || height > p.limits.MaxDimension {
		return fmt.Errorf("image is %dx%d: %w", width, height, ErrImageTooLarge)
	}
	if int64(width) > p.limits.MaxPixels/int64(height) {
		return fmt.Errorf("image is %dx%d: %w", width, height, ErrImageTooLarge)
	}
	return nil
}

func (p *Processor) render(source image.Image, size ImageSize) (Rendered, error) {
	sourceSize := source.Bounds().Size()
	width, height := boundedSize(sourceSize.X, sourceSize.Y, size.MaxWidth, size.MaxHeight)
	resized := image.NewRGBA(image.Rect(0, 0, width, height))
	draw.CatmullRom.Scale(resized, resized.Bounds(), source, source.Bounds(), draw.Over, nil)
	if size.Blurred {
		resized = obscure(resized)
	}
	return encode(resized, size.Name)
}

// encode writes a JPEG, or a PNG when part of the picture is see-through
func encode(source *image.RGBA, size string) (Rendered, error) {
	var encoded bytes.Buffer
	var err error
	if source.Opaque() {
		err = jpeg.Encode(&encoded, source, &jpeg.Options{Quality: jpegQuality})
	} else {
		err = webp.Encode(&encoded, source, webp.Options{Quality: webpQuality, Method: 4})
	}
	if err != nil {
		return Rendered{}, fmt.Errorf("encode image: %w", err)
	}
	return Rendered{Size: size, Bytes: encoded.Bytes()}, nil
}

func boundedSize(width, height, maxWidth, maxHeight int) (int, int) {
	scale := math.Min(float64(maxWidth)/float64(width), float64(maxHeight)/float64(height))
	if scale >= 1 {
		return width, height
	}
	return max(1, int(math.Round(float64(width)*scale))),
		max(1, int(math.Round(float64(height)*scale)))
}

func obscure(source image.Image) *image.RGBA {
	size := source.Bounds().Size()
	current := image.NewRGBA(image.Rect(0, 0, size.X, size.Y))
	if size.X == 0 || size.Y == 0 {
		return current
	}
	draw.Draw(current, current.Bounds(), source, source.Bounds().Min, draw.Src)
	minimum := min(size.X, size.Y)
	sigma := math.Min(72, math.Max(4, float64(minimum)*0.045))
	if minimum < 12 {
		sigma = math.Max(0.8, float64(minimum)*0.25)
	}
	for _, radius := range gaussianBoxRadii(sigma, 3) {
		current = boxBlurRGBA(current, radius)
	}
	return current
}

// gaussianBoxRadii returns the box sizes for a close three-pass Gaussian
// approximation. Sliding box passes keep large source images inexpensive while
// producing a smooth field rather than visible censorship tiles.
func gaussianBoxRadii(sigma float64, passes int) []int {
	ideal := math.Sqrt((12 * sigma * sigma / float64(passes)) + 1)
	lower := int(math.Floor(ideal))
	if lower%2 == 0 {
		lower--
	}
	upper := lower + 2
	numerator := 12*sigma*sigma - float64(passes*lower*lower+4*passes*lower+3*passes)
	useLower := int(math.Round(numerator / float64(-4*lower-4)))
	useLower = max(0, min(passes, useLower))

	radii := make([]int, passes)
	for index := range radii {
		width := upper
		if index < useLower {
			width = lower
		}
		radii[index] = max(0, (width-1)/2)
	}
	return radii
}

func boxBlurRGBA(source *image.RGBA, radius int) *image.RGBA {
	if radius < 1 {
		copy := image.NewRGBA(source.Bounds())
		draw.Draw(copy, copy.Bounds(), source, source.Bounds().Min, draw.Src)
		return copy
	}
	horizontal := image.NewRGBA(source.Bounds())
	boxBlurHorizontal(horizontal, source, radius)
	vertical := image.NewRGBA(source.Bounds())
	boxBlurVertical(vertical, horizontal, radius)
	return vertical
}

func boxBlurHorizontal(target, source *image.RGBA, radius int) {
	bounds := source.Bounds()
	divisor := 2*radius + 1
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		var red, green, blue, alpha int
		for offset := -radius; offset <= radius; offset++ {
			pixel := source.RGBAAt(clamp(bounds.Min.X+offset, bounds.Min.X, bounds.Max.X-1), y)
			red += int(pixel.R)
			green += int(pixel.G)
			blue += int(pixel.B)
			alpha += int(pixel.A)
		}
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			target.SetRGBA(x, y, color.RGBA{
				R: uint8(red / divisor), G: uint8(green / divisor),
				B: uint8(blue / divisor), A: uint8(alpha / divisor),
			})
			leaving := source.RGBAAt(clamp(x-radius, bounds.Min.X, bounds.Max.X-1), y)
			entering := source.RGBAAt(clamp(x+radius+1, bounds.Min.X, bounds.Max.X-1), y)
			red += int(entering.R) - int(leaving.R)
			green += int(entering.G) - int(leaving.G)
			blue += int(entering.B) - int(leaving.B)
			alpha += int(entering.A) - int(leaving.A)
		}
	}
}

func boxBlurVertical(target, source *image.RGBA, radius int) {
	bounds := source.Bounds()
	divisor := 2*radius + 1
	for x := bounds.Min.X; x < bounds.Max.X; x++ {
		var red, green, blue, alpha int
		for offset := -radius; offset <= radius; offset++ {
			pixel := source.RGBAAt(x, clamp(bounds.Min.Y+offset, bounds.Min.Y, bounds.Max.Y-1))
			red += int(pixel.R)
			green += int(pixel.G)
			blue += int(pixel.B)
			alpha += int(pixel.A)
		}
		for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
			target.SetRGBA(x, y, color.RGBA{
				R: uint8(red / divisor), G: uint8(green / divisor),
				B: uint8(blue / divisor), A: uint8(alpha / divisor),
			})
			leaving := source.RGBAAt(x, clamp(y-radius, bounds.Min.Y, bounds.Max.Y-1))
			entering := source.RGBAAt(x, clamp(y+radius+1, bounds.Min.Y, bounds.Max.Y-1))
			red += int(entering.R) - int(leaving.R)
			green += int(entering.G) - int(leaving.G)
			blue += int(entering.B) - int(leaving.B)
			alpha += int(entering.A) - int(leaving.A)
		}
	}
}

func clamp(value, low, high int) int {
	return min(high, max(low, value))
}
