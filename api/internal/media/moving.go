package media

import (
	"bufio"
	"bytes"
	"errors"
	"fmt"
	"io"
)

const Moving = "moving"

const (
	maxMovingBytes = 10 << 20
	maxMovingSide  = 2000
)

const TooHeavyToMove = "That picture wasn't added. A moving picture can be up to 10 MB and 2,000 pixels on each side."

var ErrTooHeavyToMove = errors.New("the picture is too large to play")

const (
	gifExtension = 0x21
	gifFrame     = 0x2c
	gifEnd       = 0x3b
	gifTiming    = 0xf9
	gifApp       = 0xff
)

type gifCopy struct {
	from   *bufio.Reader
	to     bytes.Buffer
	frames int
}

func isGIF(encoded []byte) bool {
	return bytes.HasPrefix(encoded, []byte("GIF87a")) || bytes.HasPrefix(encoded, []byte("GIF89a"))
}

// comments and other hidden text in the file are dropped
func copyFrames(source io.Reader) ([]byte, int, error) {
	c := gifCopy{from: bufio.NewReader(source)}
	if err := c.run(); err != nil {
		return nil, 0, fmt.Errorf("read a GIF: %w: %w", ErrUnsupportedImage, err)
	}
	return c.to.Bytes(), c.frames, nil
}

func (c *gifCopy) run() error {
	screen, err := c.take(13)
	if err != nil {
		return err
	}
	if !isGIF(screen) {
		return ErrUnsupportedImage
	}
	if err := c.colors(screen[10]); err != nil {
		return err
	}
	for {
		kind, err := c.from.ReadByte()
		if errors.Is(err, io.EOF) && c.frames > 0 {
			return c.to.WriteByte(gifEnd)
		}
		if err != nil {
			return err
		}
		switch kind {
		case gifEnd:
			return c.to.WriteByte(gifEnd)
		case gifFrame:
			err = c.frame()
		case gifExtension:
			err = c.extension()
		case 0:
		default:
			return fmt.Errorf("unknown block 0x%02x", kind)
		}
		if err != nil {
			return err
		}
	}
}

func (c *gifCopy) take(size int) ([]byte, error) {
	read := make([]byte, size)
	if _, err := io.ReadFull(c.from, read); err != nil {
		return nil, err
	}
	c.to.Write(read)
	return read, nil
}

func (c *gifCopy) colors(flags byte) error {
	if flags&0x80 == 0 {
		return nil
	}
	_, err := c.take(3 << (flags&7 + 1))
	return err
}

func (c *gifCopy) frame() error {
	c.to.WriteByte(gifFrame)
	about, err := c.take(9)
	if err != nil {
		return err
	}
	if err := c.colors(about[8]); err != nil {
		return err
	}
	if _, err := c.take(1); err != nil {
		return err
	}
	c.frames++
	return c.blocks()
}

func (c *gifCopy) extension() error {
	label, err := c.from.ReadByte()
	if err != nil {
		return err
	}
	kept := c.to.Len()
	c.to.Write([]byte{gifExtension, label})
	start := c.to.Len()
	if err := c.blocks(); err != nil {
		return err
	}
	body := c.to.Bytes()[start:]
	loops := len(body) == 17 && (bytes.HasPrefix(body[1:], []byte("NETSCAPE2.0")) || bytes.HasPrefix(body[1:], []byte("ANIMEXTS1.0")))
	if (label == gifTiming && len(body) == 6) || (label == gifApp && loops) {
		return nil
	}
	c.to.Truncate(kept)
	return nil
}

func (c *gifCopy) blocks() error {
	for {
		size, err := c.take(1)
		if err != nil {
			return err
		}
		if size[0] == 0 {
			return nil
		}
		if _, err := c.take(int(size[0])); err != nil {
			return err
		}
	}
}
