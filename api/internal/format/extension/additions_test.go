package extension

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"io"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/google/uuid"
)

func TestTheCodeIsReadNoFurtherThanTheLargestArchiveHolds(t *testing.T) {
	t.Parallel()
	half := MaxArchiveBytes/2 + 1<<20
	file := inspectZip(t, spindleZip(t, map[string]string{
		"spindle.json":    sampleManifest,
		"dist/backend.js": "spindle.registerTool({ name: \"near_the_start\" })\n" + padding(half),
		"dist/frontend.js": "export function setup(ctx) {\n\tctx.ui.registerDrawerTab({ title: \"Within reach\" })\n" +
			padding(half) + "\tctx.ui.registerInputBarAction({ label: \"Past the limit\" })\n}\n",
	}))
	reader := Spindle{readingTime: time.Hour}
	match, ok := reader.Match(file)
	if !ok {
		t.Fatal("the archive was not matched")
	}
	parsed, err := reader.Parse(context.Background(), file, match)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}

	want := []string{"Tools | near_the_start", "UI surfaces | Drawer tab: Within reach"}
	if got := additions(t, parsed); !slices.Equal(got, want) {
		t.Fatalf("additions = %q, want %q and nothing past the limit", got, want)
	}
}

func TestReadingThatRunsOutOfTimeKeepsWhatItFound(t *testing.T) {
	t.Parallel()
	var file bytes.Buffer
	archive := zip.NewWriter(&file)
	put(t, archive, "spindle.json", []byte(sampleManifest), zip.Deflate)
	put(t, archive, "dist/backend.js", []byte(`spindle.registerTool({ name: "read_in_time" })`), zip.Deflate)
	put(t, archive, "dist/frontend.js", []byte(padding(512<<10)+`ctx.ui.registerDrawerTab({ title: "Too late" })`), zip.Store)
	if err := archive.Close(); err != nil {
		t.Fatalf("close archive: %v", err)
	}
	store := &stallingStore{data: file.Bytes()}
	inspected, err := format.Inspect(context.Background(), store, uuid.New(), int64(file.Len()), "extension.zip")
	if err != nil {
		t.Fatalf("inspect: %v", err)
	}
	match, ok := Spindle{}.Match(inspected)
	if !ok {
		t.Fatal("the archive was not matched")
	}
	store.stallFrom, store.stallTo = 128<<10, 384<<10

	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	began := time.Now()
	parsed, err := Spindle{}.Parse(ctx, inspected, match)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if elapsed := time.Since(began); elapsed > 2*time.Second {
		t.Errorf("parse took %s, want it to stop when the time is up", elapsed)
	}
	if got := additions(t, parsed); !slices.Equal(got, []string{"Tools | read_in_time"}) {
		t.Fatalf("additions = %q, want what was read in time", got)
	}
}

// padding writes about size bytes of code that registers nothing, varied the way real code is.
func padding(size int) string {
	var code strings.Builder
	for index := 0; code.Len() < size; index++ {
		fmt.Fprintf(&code, "const value%d = %d;\n", index, index*7919%104729)
	}
	return code.String()
}

// stallingStore holds back reads of one stretch of the archive until the reader gives up.
type stallingStore struct {
	data               []byte
	stallFrom, stallTo int64
}

func (store *stallingStore) ReadRange(ctx context.Context, _ uuid.UUID, offset, length int64) (io.ReadCloser, error) {
	if offset < store.stallTo && offset+length > store.stallFrom {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	return io.NopCloser(bytes.NewReader(store.data[offset : offset+length])), nil
}

// additions reads what the parsed extension adds, each as its group and what it names.
func additions(t *testing.T, parsed format.Parsed) []string {
	t.Helper()
	list := elementOf(t, parsed, block.RoleExtensionAdditions).Content.(block.FieldList)
	named := make([]string, 0, len(list.Fields))
	for _, field := range list.Fields {
		if field.ID == uuid.Nil {
			t.Errorf("%q has no id", field.Value)
		}
		named = append(named, field.Name+" | "+field.Value)
	}
	return named
}
