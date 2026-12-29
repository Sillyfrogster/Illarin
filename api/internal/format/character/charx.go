package character

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"path"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
)

const embeddedPrefix = "embeded://"

type CharXModule struct{}

const maxArchiveFiles = 4096

// files that are not pictures live in the database
const maxMemberBytes = 128 << 20

func (CharXModule) ID() string { return CharX }

func (CharXModule) Declaration() format.Declaration { return declaration(CharX) }

func (CharXModule) OwnedSpecs() []string { return []string{V3} }

func (m CharXModule) Match(file format.Inspection) (format.Match, bool) {
	return format.MatchByDeclaration(file, m.Declaration())
}

func (m CharXModule) Parse(
	ctx context.Context,
	file format.Inspection,
	match format.Match,
) (format.Parsed, error) {
	read, err := readCard(file, match, 3, m.ID())
	if err != nil {
		return format.Parsed{}, err
	}
	held, err := readModules(ctx, file)
	if err != nil {
		return format.Parsed{}, err
	}
	if held != nil {
		read.modules, read.bundled = held, true
	}
	pictures := archivedImages(read, file, held.names())
	parsed, err := read.parsed(m.ID(), pictures)
	if err != nil {
		return format.Parsed{}, err
	}
	looks, missing := archivedLooks(held, file, parsed.Parts)
	parsed.Media = append(parsed.Media, looks...)
	parsed.Remainder = append(parsed.Remainder, missing...)
	parsed.Remainder = append(parsed.Remainder, held.mainGreeting(greetingsIn(parsed.Parts), nil)...)
	replaced := make(map[string][]byte)
	if left := held.unread(); left != nil {
		replaced[lumiverseModulesEntry] = left
	}
	members, err := archivedMembers(ctx, file, parsed.Media, replaced)
	if err != nil {
		return format.Parsed{}, err
	}
	parsed.Remainder = append(parsed.Remainder, members...)
	return parsed, nil
}

const (
	cardEntry = "card.json"
	// MemberNamespace marks a preserved file that came out of an archive.
	MemberNamespace = "archive:"
)

func archivedMembers(
	ctx context.Context,
	file format.Inspection,
	read []format.Media,
	replaced map[string][]byte,
) ([]format.Remainder, error) {
	taken := make(map[uint32]bool, len(read))
	for _, picture := range read {
		taken[picture.ImageID] = true
	}
	pictures := make(map[string]bool, len(read))
	for _, image := range file.Images {
		if image.Location.Container == format.ZIP && taken[image.ID] {
			pictures[image.Location.Name] = true
		}
	}
	if hasStillCover(file) {
		pictures[stillCoverEntry] = true
	}
	kept := make([]format.Remainder, 0)
	var held uint64
	for _, entry := range file.ZIPEntries {
		if entry.Directory || entry.Name == cardEntry || pictures[entry.Name] {
			continue
		}
		if held += entry.UncompressedSize; held > maxMemberBytes {
			return nil, format.LimitExceeded(fmt.Errorf(
				"the files in it that are not pictures take up more than %d MB", maxMemberBytes>>20,
			))
		}
		member, changed := replaced[entry.Name]
		if !changed {
			var err error
			if member, err = readArchivedMember(ctx, file, entry.Name); err != nil {
				return nil, err
			}
		}
		kept = append(kept, memberRow(entry.Name, member))
	}
	return kept, nil
}

func memberRow(name string, member []byte) format.Remainder {
	return format.Remainder{
		Owner:     format.OwnerWork,
		Namespace: MemberNamespace + name,
		Payload:   keys.Must(archivedMember{Bytes: base64.StdEncoding.EncodeToString(member)}),
	}
}

func KeepPictures(ctx context.Context, file format.Inspection, pictures []uint32) ([]format.Remainder, error) {
	kept := make([]format.Remainder, 0, len(pictures))
	held := 0
	for _, image := range file.Images {
		if image.Location.Container != format.ZIP || !slices.Contains(pictures, image.ID) {
			continue
		}
		member, err := readArchivedMember(ctx, file, image.Location.Name)
		if err != nil {
			return nil, err
		}
		if held += len(member); held > maxMemberBytes {
			return nil, format.LimitExceeded(fmt.Errorf(
				"the pictures in it that can't be opened take up more than %d MB", maxMemberBytes>>20,
			))
		}
		kept = append(kept, memberRow(image.Location.Name, member))
	}
	return kept, nil
}

func readArchivedMember(
	ctx context.Context,
	file format.Inspection,
	name string,
) ([]byte, error) {
	opened, err := file.OpenZIPEntry(ctx, name)
	if err != nil {
		return nil, fmt.Errorf("open the archived %s: %w", name, err)
	}
	defer opened.Close()
	held, err := io.ReadAll(opened)
	if err != nil {
		return nil, fmt.Errorf("read the archived %s: %w", name, err)
	}
	return held, nil
}

type archivedMember struct {
	Bytes string `json:"bytes"`
}

// ArchivedMember reads back the bytes a preserved archived file holds.
func ArchivedMember(payload []byte) ([]byte, bool) {
	var held archivedMember
	if err := json.Unmarshal(payload, &held); err != nil {
		return nil, false
	}
	given, err := base64.StdEncoding.DecodeString(held.Bytes)
	if err != nil {
		return nil, false
	}
	return given, true
}

// ArchivedMemberName is the archive entry a preserved file goes back to.
func ArchivedMemberName(namespace string) (string, bool) {
	name, marked := strings.CutPrefix(namespace, MemberNamespace)
	if !marked || name == "" || name == cardEntry {
		return "", false
	}
	if path.IsAbs(name) || strings.Contains(name, "\\") || path.Clean(name) != name {
		return "", false
	}
	if name == ".." || strings.HasPrefix(name, "../") {
		return "", false
	}
	return name, true
}

type cardFile struct {
	Type string `json:"type"`
	URI  string `json:"uri"`
	Name string `json:"name"`
	Ext  string `json:"ext"`
}

func archivePath(name string) string {
	return strings.TrimPrefix(strings.ReplaceAll(name, "\\", "/"), "./")
}

type placedPicture struct {
	path string
	role media.Role
	name string
}

func archivedImages(read card, file format.Inspection, lumiverse lumiverseNames) []format.Media {
	var files []cardFile
	_ = json.Unmarshal(read.fields["assets"], &files)
	images := make(map[string]uint32, len(file.Images))
	paths := make([]string, 0, len(file.Images))
	for _, image := range file.Images {
		path := archivePath(image.Location.Name)
		if _, listed := images[path]; image.Location.Container != format.ZIP || listed {
			continue
		}
		images[path] = image.ID
		paths = append(paths, path)
	}
	placed := placePictures(files, paths, lumiverse, false)
	found := make([]format.Media, 0, len(placed))
	for _, one := range placed {
		found = append(found, format.Media{
			Role: one.role, ImageID: images[one.path], PartRole: elementRole(one.role), Name: one.name,
		})
	}
	return found
}

// extra icons and Lumiverse's own pictures stay in the archive
func placePictures(files []cardFile, paths []string, lumiverse lumiverseNames, hasAvatar bool) []placedPicture {
	hasStill := slices.Contains(paths, stillCoverEntry) && slices.Contains(paths, coverEntry)
	untouched := func(path string) bool {
		return lumiverse.untouched[path] || hasStill && path == stillCoverEntry
	}
	named := make(map[string]bool)
	found := make([]placedPicture, 0, len(paths))
	spareIcons := make([]string, 0)
	for _, entry := range files {
		uri, embedded := strings.CutPrefix(entry.URI, embeddedPrefix)
		path := archivePath(uri)
		if !embedded || named[path] || !slices.Contains(paths, path) {
			continue
		}
		named[path] = true
		if untouched(path) {
			continue
		}
		if hasStill && path == coverEntry {
			entry.Name = mainIconFileName
		}
		if entry.Type == iconFileType && (hasAvatar || entry.Name != mainIconFileName) {
			spareIcons = append(spareIcons, path)
			continue
		}
		role, wanted := cardFileRole(entry)
		if !wanted {
			continue
		}
		hasAvatar = hasAvatar || role == media.Avatar
		found = append(found, placedPicture{path: path, role: role, name: entry.Name})
	}
	for _, path := range paths {
		if named[path] || untouched(path) {
			continue
		}
		role := archivedRole(path)
		name, listed := lumiverse.expressions[path]
		if listed {
			role = media.Expression
		}
		if role == media.Avatar {
			if hasAvatar {
				continue
			}
			hasAvatar = true
		}
		found = append(found, placedPicture{path: path, role: role, name: name})
	}
	if !hasAvatar && len(spareIcons) > 0 {
		found = append(found, placedPicture{path: spareIcons[0], role: media.Avatar})
	}
	return found
}

func PictureNames(rows []format.Remainder) map[string]string {
	names := make(map[string]string)
	for _, raw := range cardRecords(rows) {
		var file cardFile
		if json.Unmarshal(raw, &file) != nil {
			continue
		}
		if uri, embedded := strings.CutPrefix(file.URI, embeddedPrefix); embedded && file.Name != "" {
			names[archivePath(uri)] = file.Name
		}
	}
	return names
}

type KeptPicture struct {
	Namespace string
	Role      media.Role
	PartRole  part.Role
	Name      string
	Look      *part.Look
	Bytes     []byte
}

func KeptAVIF(rows []format.Remainder, hasCover bool) []KeptPicture {
	held := make(map[string]format.Remainder)
	paths := make([]string, 0)
	for _, row := range rows {
		name, archived := ArchivedMemberName(row.Namespace)
		if archived && strings.EqualFold(path.Ext(name), ".avif") {
			held[name] = row
			paths = append(paths, name)
		}
	}
	files := make([]cardFile, 0)
	for _, raw := range cardRecords(rows) {
		var file cardFile
		if json.Unmarshal(raw, &file) == nil {
			files = append(files, file)
		}
	}
	found := make([]KeptPicture, 0, len(paths))
	for _, one := range placePictures(files, paths, keptModules(rows).names(), hasCover) {
		row := held[one.path]
		if data, readable := ArchivedMember(row.Payload); readable {
			found = append(found, KeptPicture{
				Namespace: row.Namespace, Role: one.role, PartRole: elementRole(one.role), Name: one.name, Bytes: data,
			})
		}
	}
	return found
}

// archivedRole reads the layout the spec recommends, and guesses nothing beyond it.
func archivedRole(folder string) media.Role {
	switch {
	case strings.HasPrefix(folder, "assets/icon/"):
		return media.Avatar
	case strings.HasPrefix(folder, "assets/emotion/"):
		return media.Expression
	default:
		return media.Gallery
	}
}

func elementRole(role media.Role) part.Role {
	switch role {
	case media.Expression:
		return part.RoleExpressions
	case media.Gallery:
		return part.RoleGallery
	default:
		return ""
	}
}

func cardFileRole(file cardFile) (media.Role, bool) {
	switch file.Type {
	case iconFileType:
		return media.Avatar, true
	case "emotion":
		return media.Expression, true
	case "user_icon":
		return "", false
	default:
		return media.Gallery, true
	}
}

func archivedImage(file format.Inspection, path string) (uint32, bool) {
	wanted := archivePath(path)
	for _, image := range file.Images {
		if image.Location.Container != format.ZIP {
			continue
		}
		if strings.TrimPrefix(image.Location.Name, "./") == wanted {
			return image.ID, true
		}
	}
	return 0, false
}
