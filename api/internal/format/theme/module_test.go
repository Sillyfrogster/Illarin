package theme

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const sillyTavernTheme = `{
	"name":"Midnight violet",
	"main_text_color":"rgba(244,241,246,1)",
	"italics_text_color":"rgba(214,203,236,1)",
	"underline_text_color":"rgba(169,139,234,1)",
	"quote_text_color":"rgba(185,179,192,1)",
	"blur_tint_color":"rgba(13,12,17,.9)",
	"chat_tint_color":"rgba(21,20,27,.94)",
	"user_mes_blur_tint_color":"rgba(35,30,45,.92)",
	"bot_mes_blur_tint_color":"rgba(25,23,32,.92)",
	"shadow_color":"rgba(0,0,0,.4)",
	"border_color":"rgba(55,52,64,1)",
	"blur_strength":8,
	"shadow_width":2,
	"font_scale":1,
	"avatar_style":1,
	"chat_display":1,
	"toastr_position":"toast-top-right",
	"chat_width":56,
	"fast_ui_mode":false,
	"waifuMode":false,
	"noShadows":false,
	"timer_enabled":true,
	"timestamps_enabled":true,
	"timestamp_model_icon":false,
	"mesIDDisplay_enabled":true,
	"hideChatAvatars_enabled":false,
	"message_token_count_enabled":false,
	"expand_message_actions":true,
	"enableZenSliders":false,
	"enableLabMode":false,
	"hotswap_enabled":true,
	"bogus_folders":false,
	"zoomed_avatar_magnification":false,
	"reduced_motion":false,
	"compact_input_area":false,
	"custom_css":"body { letter-spacing: .01em; }",
	"future_setting":"kept"
}`

const lumiverseTheme = `{
	"format":3,
	"name":"Violet archive",
	"author":"A creator",
	"description":"A graphite theme with a quiet violet accent.",
	"createdAt":"2026-01-15T14:30:00Z",
	"bundleId":"violet-archive",
	"theme":{
		"id":"violet-archive",
		"name":"Violet archive",
		"mode":"dark",
		"accent":{"h":262,"s":64,"l":62},
		"statusColors":{"online":"#72c49a"},
		"baseColorsByMode":{"dark":{
			"primary":"#a98bea",
			"secondary":"#776391",
			"background":"#0d0c11",
			"text":"#f4f1f6",
			"danger":"#ef8da8",
			"success":"#72c49a",
			"warning":"#e3b86a",
			"speech":"#f4f1f6",
			"thoughts":"#b9b3c0"
		}},
		"radiusScale":1,
		"enableGlass":false,
		"characterAware":true
	},
	"globalCSS":"@font-face { font-family: Archive; src: url(assets/archive.woff2); }",
	"components":{
		"messages":{"css":".message { padding: 1rem; }","enabled":true,"future":"kept"},
		"composer":{"css":".composer { opacity: .8; }","enabled":false}
	},
	"assets":[{
		"slug":"archive-font",
		"originalFilename":"Archive.woff2",
		"mimeType":"font/woff2",
		"tags":["font"],
		"metadata":{"family":"Archive"},
		"archivePath":"assets/archive.woff2"
	}]
}`

func TestSillyTavernThemeRoundTrip(t *testing.T) {
	t.Parallel()
	parsed := parse(t, inspect(t, []byte(sillyTavernTheme), "theme.json"))
	if parsed.Header.Name != "Midnight violet" {
		t.Errorf("name = %q, want the theme name", parsed.Header.Name)
	}
	palette := contentFor(t, parsed.Parts, part.RoleThemeTokens).(part.ColorSet)
	if len(palette.Modes) != 1 || len(palette.Modes[0].Colors) != 10 {
		t.Fatalf("palette = %+v, want the ten flat colours", palette)
	}
	controls := contentFor(t, parsed.Parts, part.RoleThemeControls).(part.SettingGroup)
	if len(sillyTavernControls) != 24 || controls.Supplied() != len(sillyTavernControls) {
		t.Errorf("supplied controls = %d of %d, want all 24", controls.Supplied(), len(sillyTavernControls))
	}
	styles := contentFor(t, parsed.Parts, part.RoleStylesheets).(part.StylesheetSet)
	if styles.Global != "body { letter-spacing: .01em; }" || len(styles.Stylesheets) != 0 {
		t.Errorf("stylesheets = %+v, want the one custom CSS string", styles)
	}

	written := write(t, SillyTavernModule{}, parsed)
	var document map[string]json.RawMessage
	if err := json.Unmarshal(written.Body, &document); err != nil {
		t.Fatalf("decode written theme: %v", err)
	}
	if string(document["future_setting"]) != `"kept"` ||
		string(document["main_text_color"]) != `"rgba(244,241,246,1)"` {
		t.Errorf("written theme did not restore known and preserved fields: %s", written.Body)
	}
}

func TestLumiverseThemeRoundTrip(t *testing.T) {
	t.Parallel()
	bundle := themeBundle(t, lumiverseTheme, map[string][]byte{
		"assets/archive.woff2": []byte("font fixture"),
	})
	parsed := parse(t, inspect(t, bundle, "violet.lumitheme"))
	if parsed.Header.Name != "Violet archive" ||
		parsed.Header.Blurb != "A graphite theme with a quiet violet accent." ||
		parsed.Header.CreditedAuthor != "A creator" {
		t.Errorf("header = %+v, want name, blurb and credited author", parsed.Header)
	}
	palette := contentFor(t, parsed.Parts, part.RoleThemeTokens).(part.ColorSet)
	if len(palette.Modes) != 1 || palette.Modes[0].Name != "dark" || len(palette.Modes[0].Colors) != 9 {
		t.Fatalf("palette = %+v, want the nine dark-mode colours", palette)
	}
	styles := contentFor(t, parsed.Parts, part.RoleStylesheets).(part.StylesheetSet)
	if len(styles.Stylesheets) != 2 || len(styles.Files) != 1 ||
		!bytes.Equal(styles.Files[0].Data, []byte("font fixture")) {
		t.Fatalf("stylesheets = %+v, want two components and the font", styles)
	}
	encodedStyles, err := json.Marshal(styles)
	if err != nil || bytes.Contains(encodedStyles, []byte("null")) {
		t.Errorf("stylesheets JSON = %s, want arrays at the API boundary", encodedStyles)
	}

	written := write(t, LumiverseModule{}, parsed)
	entries := archiveEntries(t, written.Body)
	if !bytes.Equal(entries["assets/archive.woff2"], []byte("font fixture")) {
		t.Errorf("written font = %q, want the source bytes", entries["assets/archive.woff2"])
	}
	var document map[string]json.RawMessage
	if err := json.Unmarshal(entries["theme.json"], &document); err != nil {
		t.Fatalf("decode written theme.json: %v", err)
	}
	if string(document["description"]) != `"A graphite theme with a quiet violet accent."` ||
		!bytes.Contains(document["theme"], []byte(`"statusColors"`)) ||
		!bytes.Contains(document["components"], []byte(`"future":"kept"`)) {
		t.Errorf("written bundle lost bound or preserved fields: %s", entries["theme.json"])
	}
}

func TestLumiverseThemeShapesAreKept(t *testing.T) {
	t.Parallel()
	whole := strings.Repeat("Warm lamps on a dark page. ", 40)
	for _, test := range []struct{ name, theme string }{
		{"accent only", `{"accent":{"h":262,"s":64,"l":62},"mode":"dark"}`},
		{"older colors", `{"baseColors":{"primary":"#a98bea","backgroundDeep":"#0a0712"}}`},
		{"styles only", `null`},
	} {
		t.Run(test.name, func(t *testing.T) {
			source := `{"format":3,"name":"Lamplight","author":"Odile","description":"` + whole + `",
				"createdAt":1766500000,"bundleId":"b1","theme":` + test.theme + `,
				"globalCSS":".m{}","globalCSSEnabled":true,"components":{},"assets":[]}`
			parsed := parse(t, inspect(t, themeBundle(t, source, nil), "a.lumitheme"))
			written := archiveEntries(t, write(t, LumiverseModule{}, parsed).Body)["theme.json"]
			var before, after any
			if err := errors.Join(
				json.Unmarshal([]byte(source), &before), json.Unmarshal(written, &after),
			); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(before, after) {
				t.Errorf("wrote %s\nwant %s", written, source)
			}
		})
	}
}

func TestLumiverseThemeOpensWithoutKeptData(t *testing.T) {
	t.Parallel()
	recorded := time.Date(2026, 3, 1, 0, 0, 0, 0, time.UTC)
	written, err := LumiverseModule{}.Write(context.Background(), format.ExportWork{
		ID: uuid.New(), Type: Type, RecordedAt: recorded, Header: format.Header{Name: "Bare"},
		Parts: []part.Part{{
			ID: uuid.New(), Type: part.TypeStylesheetSet, Role: part.RoleStylesheets,
			Content: part.StylesheetSet{Files: []part.StylesheetFile{
				{ID: part.NewItemID(), Path: "assets/the hall (1).jpg", Data: []byte("picture")},
			}},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	entries := archiveEntries(t, written.Body)
	var document struct {
		CreatedAt  float64                    `json:"createdAt"`
		BundleID   string                     `json:"bundleId"`
		Theme      json.RawMessage            `json:"theme"`
		GlobalCSS  *string                    `json:"globalCSS"`
		Components map[string]json.RawMessage `json:"components"`
		Assets     []struct{ Slug, ArchivePath string }
	}
	if err := json.Unmarshal(entries["theme.json"], &document); err != nil {
		t.Fatal(err)
	}
	if document.CreatedAt != float64(recorded.Unix()) || document.BundleID == "" ||
		document.GlobalCSS == nil || document.Components == nil || len(document.Assets) != 1 {
		t.Fatalf("theme.json = %s, want every field Lumiverse asks for", entries["theme.json"])
	}
	picture := document.Assets[0]
	if picture.Slug != "assets/the hall (1).jpg" || picture.ArchivePath != "assets/001-the-hall-1.jpg" ||
		string(entries[picture.ArchivePath]) != "picture" {
		t.Errorf("picture = %+v, want its own name and a path Lumiverse opens", picture)
	}
}

func TestLumiverseStylesOpenInTheApp(t *testing.T) {
	t.Parallel()
	written, err := LumiverseModule{}.Write(context.Background(), format.ExportWork{
		ID: uuid.New(), Type: Type, Header: format.Header{Name: "Lanterns"},
		Parts: []part.Part{{
			ID: uuid.New(), Type: part.TypeStylesheetSet, Role: part.RoleStylesheets,
			Content: part.StylesheetSet{
				Global: `.chat { background: url('./assets/Lantern.svg'); }`,
				Stylesheets: []part.Stylesheet{{
					ID: part.NewItemID(), Name: "home", CSS: `.home { background: url(assets/hall.png); }`, Enabled: true,
				}},
				Files: []part.StylesheetFile{
					{ID: part.NewItemID(), Path: "assets/001-lantern.svg", Data: []byte("lantern")},
					{ID: part.NewItemID(), Path: "assets/002-hall.png", Data: []byte("hall")},
					{ID: part.NewItemID(), Path: "assets/003-hall.png", Data: []byte("other hall")},
				},
			},
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	var document struct {
		Assets     []struct{ Slug string }
		Components map[string]struct{ TSX *string }
	}
	if err := json.Unmarshal(archiveEntries(t, written.Body)["theme.json"], &document); err != nil {
		t.Fatal(err)
	}
	if len(document.Assets) != 3 || document.Assets[2].Slug != "assets/003-hall.png" || document.Assets[0].Slug != "assets/Lantern.svg" || document.Assets[1].Slug != "assets/hall.png" {
		t.Errorf("files are named %+v, want the names the stylesheets use", document.Assets)
	}
	if document.Components["home"].TSX == nil {
		t.Error("a component has no code field, and Lumiverse fails to open it")
	}
	again := parse(t, inspect(t, written.Body, "lanterns.lumitheme"))
	styles := contentFor(t, again.Parts, part.RoleStylesheets).(part.StylesheetSet)
	if styles.Global != `.chat { background: url('./assets/Lantern.svg'); }` ||
		len(styles.Stylesheets) != 1 || styles.Stylesheets[0].CSS != `.home { background: url(assets/hall.png); }` ||
		len(styles.Files) != 3 || string(styles.Files[0].Data) != "lantern" || string(styles.Files[1].Data) != "hall" {
		t.Errorf("read back %+v, want the same styles and files", styles)
	}
}

func TestStylesheetLossIsShown(t *testing.T) {
	t.Parallel()
	registry := format.NewRegistry()
	for _, module := range Modules() {
		if err := registry.Register(module); err != nil {
			t.Fatalf("register %s: %v", module.ID(), err)
		}
	}
	colors := part.Part{
		ID: uuid.New(), Type: part.TypeColorSet, Role: part.RoleThemeTokens,
		Content: part.ColorSet{Modes: []part.ColorMode{{Colors: []part.Color{
			{ID: part.NewItemID(), Name: "main_text_color", Value: "rgba(244,241,246,1)"},
		}}}},
	}

	tests := []struct {
		name       string
		styles     part.StylesheetSet
		verdict    format.Verdict
		reasonPart string
	}{
		{
			name:    "one stylesheet",
			styles:  part.StylesheetSet{Global: "body {}"},
			verdict: format.Carried,
		},
		{
			name: "enabled component",
			styles: part.StylesheetSet{Global: "body {}", Stylesheets: []part.Stylesheet{{
				ID: part.NewItemID(), Name: "messages", CSS: ".message {}", Enabled: true,
			}}},
			verdict: format.Reduced, reasonPart: "joined",
		},
		{
			name: "disabled component alone",
			styles: part.StylesheetSet{Stylesheets: []part.Stylesheet{{
				ID: part.NewItemID(), Name: "messages", CSS: ".message {}", Enabled: false,
			}}},
			verdict: format.Dropped,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			parts := []part.Part{colors, {
				ID: uuid.New(), Type: part.TypeStylesheetSet, Role: part.RoleStylesheets,
				Content: test.styles,
			}}
			targets := registry.OfferedFormats(format.CapabilitySubject{
				Type: Type, Parts: parts,
			})
			if len(targets) != 1 || targets[0].Format != SillyTavernID {
				t.Fatalf("targets = %+v, want only the SillyTavern theme", targets)
			}
			loss, ok := roleLoss(targets[0], part.RoleStylesheets)
			if !ok || loss.Verdict != test.verdict ||
				(test.reasonPart != "" && !strings.Contains(loss.Reason, test.reasonPart)) {
				t.Errorf("stylesheet loss = %+v, want %s containing %q",
					loss, test.verdict, test.reasonPart)
			}
		})
	}
}

func TestEnabledStylesheetsAreJoined(t *testing.T) {
	t.Parallel()
	written := write(t, SillyTavernModule{}, format.Parsed{
		Header: format.Header{Name: "Violet archive"},
		Parts: []part.Part{{
			ID: uuid.New(), Type: part.TypeStylesheetSet, Role: part.RoleStylesheets,
			Content: part.StylesheetSet{
				Global: "body {}",
				Stylesheets: []part.Stylesheet{
					{ID: part.NewItemID(), Name: "messages", CSS: ".message {}", Enabled: true},
					{ID: part.NewItemID(), Name: "composer", CSS: ".composer {}", Enabled: false},
				},
			},
		}},
	})
	var document map[string]json.RawMessage
	if err := json.Unmarshal(written.Body, &document); err != nil {
		t.Fatalf("decode written theme: %v", err)
	}
	var css string
	if err := json.Unmarshal(document["custom_css"], &css); err != nil {
		t.Fatalf("decode custom CSS: %v", err)
	}
	if !strings.HasPrefix(css, "/* Main stylesheet */\nbody {}") ||
		!strings.Contains(css, "/* Component: messages */\n.message {}") ||
		strings.Contains(css, ".composer {}") {
		t.Errorf("joined CSS = %q, want named main and enabled component sources only", css)
	}
}

func roleLoss(target format.Offered, role part.Role) (format.RoleLoss, bool) {
	for _, loss := range target.Roles {
		if loss.Role == role {
			return loss, true
		}
	}
	return format.RoleLoss{}, false
}

func contentFor(t *testing.T, parts []part.Part, role part.Role) part.Content {
	t.Helper()
	for _, element := range parts {
		if element.Role == role {
			return element.Content
		}
	}
	t.Fatalf("no %s element in %+v", role, parts)
	return nil
}

func parse(t *testing.T, file format.Inspection) format.Parsed {
	t.Helper()
	resolution, matched, err := testRegistry(t).Resolve(file)
	if err != nil {
		t.Fatalf("resolve: %v", err)
	}
	if !matched {
		t.Fatal("no module matched the theme")
	}
	parsed, err := resolution.Module.Parse(context.Background(), file, resolution.Match)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	return parsed
}

func write(t *testing.T, module format.Reader, parsed format.Parsed) format.MainFile {
	t.Helper()
	writer := module.(format.Writer)
	written, err := writer.Write(context.Background(), format.ExportWork{
		Type: Type, Header: parsed.Header, Parts: parsed.Parts, Preserved: parsed.Remainder,
	})
	if err != nil {
		t.Fatalf("write %s: %v", module.ID(), err)
	}
	return written
}

func testRegistry(t *testing.T) *format.Registry {
	t.Helper()
	registry := format.NewRegistry()
	for _, module := range Modules() {
		if err := registry.Register(module); err != nil {
			t.Fatalf("register %s: %v", module.ID(), err)
		}
	}
	return registry
}

type memoryStore struct{ data []byte }

func (s memoryStore) ReadRange(_ context.Context, _ uuid.UUID, offset, length int64) (io.ReadCloser, error) {
	if offset < 0 || offset+length > int64(len(s.data)) {
		return nil, errors.New("range outside the blob")
	}
	return io.NopCloser(bytes.NewReader(s.data[offset : offset+length])), nil
}

func inspect(t *testing.T, data []byte, filename string) format.Inspection {
	t.Helper()
	file, err := format.Inspect(
		context.Background(), memoryStore{data: data}, uuid.New(), int64(len(data)), filename,
	)
	if err != nil {
		t.Fatalf("inspect %s: %v", filename, err)
	}
	return file
}

func themeBundle(t *testing.T, document string, files map[string][]byte) []byte {
	t.Helper()
	var output bytes.Buffer
	archive := zip.NewWriter(&output)
	writeArchiveEntry(t, archive, "theme.json", []byte(document))
	for name, data := range files {
		writeArchiveEntry(t, archive, name, data)
	}
	if err := archive.Close(); err != nil {
		t.Fatalf("close theme bundle: %v", err)
	}
	return output.Bytes()
}

func writeArchiveEntry(t *testing.T, archive *zip.Writer, name string, data []byte) {
	t.Helper()
	entry, err := archive.Create(name)
	if err != nil {
		t.Fatalf("create %s: %v", name, err)
	}
	if _, err := entry.Write(data); err != nil {
		t.Fatalf("write %s: %v", name, err)
	}
}

func archiveEntries(t *testing.T, data []byte) map[string][]byte {
	t.Helper()
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatalf("open written archive: %v", err)
	}
	entries := make(map[string][]byte, len(archive.File))
	for _, entry := range archive.File {
		opened, err := entry.Open()
		if err != nil {
			t.Fatalf("open %s: %v", entry.Name, err)
		}
		entries[entry.Name], err = io.ReadAll(opened)
		opened.Close()
		if err != nil {
			t.Fatalf("read %s: %v", entry.Name, err)
		}
	}
	return entries
}
