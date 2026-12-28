package theme

import (
	"archive/zip"
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

func readLumiverse(ctx context.Context, file format.Inspection, payload format.Payload) (format.Parsed, error) {
	source := maps.Clone(payload.Root)
	delete(source, "format")
	header := format.Header{}
	keys.Take(source, "name", &header.Name)
	keys.Take(source, "author", &header.CreditedAuthor)
	var description string
	if rawDescription, present := source["description"]; present && json.Unmarshal(rawDescription, &description) == nil {
		if len([]rune(description)) <= format.MaxBlurbRunes {
			header.Blurb = description
			delete(source, "description")
		}
	}
	var createdAt *time.Time
	if written, ok := createdTime(source["createdAt"]); ok {
		createdAt = &written
	}

	var theme map[string]json.RawMessage
	if value, present := source["theme"]; !present || json.Unmarshal(value, &theme) != nil {
		return format.Parsed{}, format.MalformedInput(fmt.Errorf("%s theme: expected an object or null", LumiverseID))
	}
	delete(source, "theme")
	parts := make([]part.Part, 0, 3)
	if palette := readLumiversePalette(theme); !palette.Empty() {
		parts = append(parts, part.Part{
			ID: uuid.New(), Type: part.TypeColorSet, Role: part.RoleThemeTokens, Content: palette,
		})
	}
	if settings := readLumiverseControls(theme); len(settings) > 0 {
		parts = append(parts, part.Part{
			ID: uuid.New(), Type: part.TypeSettingGroup, Role: part.RoleThemeControls,
			Content: part.SettingGroup{Settings: settings},
		})
	}
	if len(theme) > 0 {
		source["theme"] = raw(theme)
	}

	styles, itemRows := readLumiverseStyles(ctx, file, source)
	if !styles.Empty() {
		parts = append(parts, part.Part{
			ID: uuid.New(), Type: part.TypeStylesheetSet, Role: part.RoleStylesheets,
			Content: styles,
		})
	}

	return format.Parsed{
		Type: Type, Format: LumiverseID, CreatedAt: createdAt,
		Header: header, Parts: parts,
		Remainder: themeRemainder(lumiverseNamespace, source, itemRows...),
	}, nil
}

func readLumiversePalette(theme map[string]json.RawMessage) part.ColorSet {
	modes := make([]part.ColorMode, 0)
	byMode := keys.Object(theme["baseColorsByMode"])
	for _, name := range slices.Sorted(maps.Keys(byMode)) {
		if name == "" {
			continue
		}
		colors, left := readLumiverseColors(byMode[name])
		if len(colors) == 0 {
			continue
		}
		modes = append(modes, part.ColorMode{Name: name, Colors: colors})
		delete(byMode, name)
		if len(left) > 0 {
			byMode[name] = raw(left)
		}
	}
	if len(modes) > 0 {
		delete(theme, "baseColorsByMode")
		if len(byMode) > 0 {
			theme["baseColorsByMode"] = raw(byMode)
		}
		return part.ColorSet{Modes: modes}
	}
	if colors, left := readLumiverseColors(theme["baseColors"]); len(colors) > 0 {
		modes = append(modes, part.ColorMode{Colors: colors})
		delete(theme, "baseColors")
		if len(left) > 0 {
			theme["baseColors"] = raw(left)
		}
	}
	return part.ColorSet{Modes: modes}
}

func readLumiverseColors(value json.RawMessage) ([]part.Color, map[string]json.RawMessage) {
	left := keys.Object(value)
	colors := make([]part.Color, 0, len(lumiverseColors))
	for _, name := range lumiverseColors {
		var text string
		if keys.Take(left, name, &text) {
			colors = append(colors, part.Color{ID: part.NewItemID(), Name: name, Value: text})
		}
	}
	return colors, left
}

func readLumiverseControls(theme map[string]json.RawMessage) []part.Setting {
	settings := make([]part.Setting, 0, len(lumiverseControls))
	for _, slot := range lumiverseControls {
		value, present := theme[slot.name]
		if !present {
			continue
		}
		if slot.name == "accent" {
			var object map[string]json.RawMessage
			if json.Unmarshal(value, &object) != nil {
				continue
			}
			text := string(value)
			delete(theme, slot.name)
			settings = append(settings, part.Setting{
				ID: part.NewItemID(), Name: slot.name, Type: part.SettingText,
				Value: &part.Value{Text: &text},
			})
			continue
		}
		read, ok := readSetting(value, slot.settingType)
		if !ok {
			continue
		}
		delete(theme, slot.name)
		settings = append(settings, part.Setting{
			ID: part.NewItemID(), Name: slot.name, Type: slot.settingType, Value: read,
		})
	}
	return settings
}

func readLumiverseStyles(
	ctx context.Context,
	file format.Inspection,
	source map[string]json.RawMessage,
) (part.StylesheetSet, []itemRemainder) {
	styles := part.StylesheetSet{
		Stylesheets: []part.Stylesheet{}, Files: []part.StylesheetFile{},
	}
	keys.Take(source, "globalCSS", &styles.Global)
	rows := make([]itemRemainder, 0)

	if rawComponents, present := source["components"]; present {
		var components map[string]json.RawMessage
		if json.Unmarshal(rawComponents, &components) == nil {
			delete(source, "components")
			unread := make(map[string]json.RawMessage)
			for _, name := range slices.Sorted(maps.Keys(components)) {
				var fields map[string]json.RawMessage
				if json.Unmarshal(components[name], &fields) != nil {
					unread[name] = components[name]
					continue
				}
				var css string
				if !keys.Take(fields, "css", &css) {
					unread[name] = components[name]
					continue
				}
				enabled := true
				keys.Take(fields, "enabled", &enabled)
				id := part.NewItemID()
				styles.Stylesheets = append(styles.Stylesheets, part.Stylesheet{
					ID: id, Name: name, CSS: css, Enabled: enabled,
				})
				rows = append(rows, itemRemainder{
					namespace: lumiverseComponentNamespace, id: id, fields: fields,
				})
			}
			if len(unread) > 0 {
				source["components"] = raw(unread)
			}
		}
	}

	if rawFiles, present := source["assets"]; present {
		var descriptors []json.RawMessage
		if json.Unmarshal(rawFiles, &descriptors) == nil {
			delete(source, "assets")
			unread := make([]json.RawMessage, 0)
			for _, descriptor := range descriptors {
				var fields map[string]json.RawMessage
				if json.Unmarshal(descriptor, &fields) != nil {
					unread = append(unread, descriptor)
					continue
				}
				var archivePath, mediaType string
				if !keys.Take(fields, "archivePath", &archivePath) || !safeArchivePath(archivePath) {
					unread = append(unread, descriptor)
					continue
				}
				keys.Take(fields, "mimeType", &mediaType)
				opened, err := file.OpenZIPEntry(ctx, archivePath)
				if err != nil {
					unread = append(unread, descriptor)
					continue
				}
				data, err := io.ReadAll(opened)
				opened.Close()
				if err != nil {
					unread = append(unread, descriptor)
					continue
				}
				id := part.NewItemID()
				styles.Files = append(styles.Files, part.StylesheetFile{
					ID: id, Path: archivePath, MediaType: mediaType, Data: data,
				})
				rows = append(rows, itemRemainder{
					namespace: lumiverseFileNamespace, id: id, fields: fields,
				})
			}
			if len(unread) > 0 {
				source["assets"] = raw(unread)
			}
		}
	}
	return styles, rows
}

func (LumiverseModule) Write(_ context.Context, work format.ExportWork) (format.MainFile, error) {
	held := keepTheme(work.Preserved)
	body := held.body(lumiverseNamespace)
	theme := keys.Object(body["theme"])
	delete(body, "theme")
	body["format"] = raw(3)
	body["name"] = raw(work.Header.Name)
	body["author"] = raw(work.Header.CreditedAuthor)
	if _, whole := body["description"]; !whole || work.Header.Blurb != "" {
		body["description"] = raw(work.Header.Blurb)
	}
	body["createdAt"] = lumiverseCreated(body["createdAt"], work.RecordedAt)
	var bundle string
	if json.Unmarshal(body["bundleId"], &bundle) != nil || bundle == "" {
		body["bundleId"] = raw(work.ID.String())
	}

	if content, ok := work.Content(part.RoleThemeTokens); ok {
		if palette, isPalette := content.(part.ColorSet); isPalette {
			writeLumiversePalette(theme, palette)
		}
	}
	if content, ok := work.Content(part.RoleThemeControls); ok {
		for _, setting := range themeSettings(content) {
			if setting.Value == nil || !slices.ContainsFunc(lumiverseControls, func(slot namedSlot) bool {
				return slot.name == setting.Name
			}) {
				continue
			}
			if setting.Name == "accent" && setting.Value.Text != nil {
				var accent map[string]json.RawMessage
				if json.Unmarshal([]byte(*setting.Value.Text), &accent) == nil {
					theme[setting.Name] = raw(accent)
				}
				continue
			}
			theme[setting.Name] = writeSetting(setting)
		}
	}
	body["theme"] = raw(nil)
	if len(theme) > 0 {
		body["theme"] = raw(theme)
	}

	content, _ := work.Content(part.RoleStylesheets)
	styles, _ := content.(part.StylesheetSet)
	body["globalCSS"] = raw(styles.Global)
	components := keys.Object(body["components"])
	for _, sheet := range styles.Stylesheets {
		fields := held.item(lumiverseComponentNamespace, sheet.ID)
		fields["css"] = raw(sheet.CSS)
		fields["enabled"] = raw(sheet.Enabled)
		if _, present := fields["tsx"]; !present {
			fields["tsx"] = raw("")
		}
		components[sheet.Name] = raw(fields)
	}
	body["components"] = raw(components)
	descriptors := preservedWorkDescriptors(body["assets"])
	files := slices.Clone(styles.Files)
	named := namesInStyles(styles)
	for at, attached := range files {
		if !safeArchivePath(attached.Path) {
			return format.MainFile{}, format.SafetyViolation(fmt.Errorf(
				"theme asset path %q is not safe", attached.Path,
			))
		}
		files[at].Path = lumiversePath(attached.Path, at)
		fields := held.item(lumiverseFileNamespace, attached.ID)
		fields["archivePath"] = raw(files[at].Path)
		fields["mimeType"] = raw(attached.MediaType)
		if _, present := fields["originalFilename"]; !present {
			fields["originalFilename"] = raw(path.Base(attached.Path))
		}
		var slug string
		if json.Unmarshal(fields["slug"], &slug) != nil || slug == "" {
			loose := unnumbered(attached.Path)
			fields["slug"] = raw(cmp.Or(named[attached.Path], named[loose], attached.Path))
			delete(named, loose)
		}
		descriptors = append(descriptors, raw(fields))
	}
	body["assets"] = raw(descriptors)
	return writeLumiverseBundle(body, files)
}

var (
	fileInStyles = regexp.MustCompile(`url\(\s*["']?(?:\./)?(assets/[^)"'?#]+)`)
	fileNumber   = regexp.MustCompile(`^\d{3}-`)
)

// Lumiverse matches files to the names in the CSS
func namesInStyles(styles part.StylesheetSet) map[string]string {
	css := styles.Global
	for _, sheet := range styles.Stylesheets {
		css += "\n" + sheet.CSS
	}
	own := make(map[string]bool)
	for _, file := range styles.Files {
		own[file.Path] = true
	}
	named := make(map[string]string)
	for _, found := range fileInStyles.FindAllStringSubmatch(css, -1) {
		name := strings.TrimSpace(found[1])
		if own[name] {
			named[name] = name
		} else {
			named[unnumbered(name)] = name
		}
	}
	return named
}

func unnumbered(name string) string {
	return fileNumber.ReplaceAllString(strings.ToLower(path.Base(name)), "")
}

func writeLumiversePalette(theme map[string]json.RawMessage, palette part.ColorSet) {
	modes := keys.Object(theme["baseColorsByMode"])
	for _, mode := range palette.Modes {
		older := mode.Name == ""
		colors := keys.Object(modes[mode.Name])
		if older {
			colors = keys.Object(theme["baseColors"])
		}
		for _, color := range mode.Colors {
			if color.Value != "" && slices.Contains(lumiverseColors, color.Name) {
				colors[color.Name] = raw(color.Value)
			}
		}
		if older {
			theme["baseColors"] = raw(colors)
		} else {
			modes[mode.Name] = raw(colors)
		}
	}
	if len(modes) > 0 {
		theme["baseColorsByMode"] = raw(modes)
	}
}

func createdTime(value json.RawMessage) (time.Time, bool) {
	var text string
	if json.Unmarshal(value, &text) != nil {
		return time.Time{}, false
	}
	written, err := time.Parse(time.RFC3339, text)
	return written, err == nil
}

// Lumiverse refuses a theme whose createdAt is not a number
func lumiverseCreated(value json.RawMessage, recorded time.Time) json.RawMessage {
	var seconds *float64
	if json.Unmarshal(value, &seconds) == nil && seconds != nil {
		return value
	}
	if written, ok := createdTime(value); ok {
		recorded = written
	}
	return raw(max(0, recorded.Unix()))
}

var (
	lumiversePathShape = regexp.MustCompile(`^[A-Za-z0-9._/-]+$`)
	outsideFileName    = regexp.MustCompile(`[^A-Za-z0-9._-]+`)
)

// Lumiverse refuses a whole theme over one file name it finds unsafe
func lumiversePath(name string, at int) string {
	if lumiversePathShape.MatchString(name) && !strings.Contains(name, "..") {
		return name
	}
	extension := outsideFileName.ReplaceAllString(path.Ext(name), "")
	stem := strings.TrimSuffix(path.Base(name), path.Ext(name))
	stem = strings.Trim(outsideFileName.ReplaceAllString(strings.ReplaceAll(stem, ".", "-"), "-"), "-")
	if stem == "" {
		stem = "file"
	}
	return fmt.Sprintf("assets/%03d-%s%s", at+1, stem, strings.TrimSuffix(extension, "."))
}

func preservedWorkDescriptors(value json.RawMessage) []json.RawMessage {
	var descriptors []json.RawMessage
	_ = json.Unmarshal(value, &descriptors)
	if descriptors == nil {
		return []json.RawMessage{}
	}
	return descriptors
}

func writeLumiverseBundle(document map[string]json.RawMessage, files []part.StylesheetFile) (format.MainFile, error) {
	encoded, err := json.Marshal(document)
	if err != nil {
		return format.MainFile{}, fmt.Errorf("write the Lumiverse theme: %w", err)
	}
	var output bytes.Buffer
	archive := zip.NewWriter(&output)
	if err := writeZipEntry(archive, "theme.json", encoded); err != nil {
		return format.MainFile{}, err
	}
	for _, attached := range files {
		if err := writeZipEntry(archive, attached.Path, attached.Data); err != nil {
			return format.MainFile{}, err
		}
	}
	if err := archive.Close(); err != nil {
		return format.MainFile{}, fmt.Errorf("finish the Lumiverse theme bundle: %w", err)
	}
	return format.MainFile{
		Body: output.Bytes(), MediaType: "application/zip", Extension: ".lumitheme",
	}, nil
}

func writeZipEntry(archive *zip.Writer, name string, data []byte) error {
	entry, err := archive.Create(name)
	if err != nil {
		return fmt.Errorf("create theme bundle entry %q: %w", name, err)
	}
	if _, err := entry.Write(data); err != nil {
		return fmt.Errorf("write theme bundle entry %q: %w", name, err)
	}
	return nil
}

func safeArchivePath(name string) bool {
	return name != "" && !strings.Contains(name, "\\") && !strings.HasPrefix(name, "/") &&
		path.Clean(name) == name && name != "." && name != ".." && !strings.HasPrefix(name, "../")
}
