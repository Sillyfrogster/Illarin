package character

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"reflect"
	"slices"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

const (
	dressedCard = `{"spec":"chara_card_v3","spec_version":"3.0","data":{
		"name":"Ana","description":"Quiet","personality":"Patient","scenario":"After closing",
		"first_mes":"Hello","alternate_greetings":["Snow again.","Many years on."],
		"assets":[
			{"type":"icon","uri":"embeded://assets/icon/image/main.png","name":"main","ext":"png"},
			{"type":"icon","uri":"embeded://assets/icon/image/winter.png","name":"Winter","ext":"png"}]}}`
	dressedModules = `{"version":1,
		"alternate_fields":{
			"description":[{"id":"cold","label":"Cold","content":"Wrapped in wool"},{"id":"spare","label":"Unused","content":"Nobody wears this"}],
			"scenario":[{"id":"snowed","label":"Snowed in","content":"The road is gone"}]},
		"alternate_avatars":[
			{"id":"winter","label":"Winter","path":"assets/icon/image/winter.png","note":"kept"},
			{"id":"broken","label":"Broken","path":"assets/icon/image/broken.avif"},
			{"id":"old","label":"Years later","path":"assets/icon/image/old.png"},
			{"id":"plain","label":"Plain","path":"assets/icon/image/plain.png"}],
		"avatar_bindings":{
			"primary":{"greeting_index":1},
			"winter":{"description":"cold","scenario":"snowed","personality":null,"greeting_index":1},
			"old":{"description":"cold","greeting_index":2}}}`
)

func shade(t *testing.T, level uint8) []byte {
	t.Helper()
	picture := image.NewGray(image.Rect(0, 0, 2, 2))
	picture.SetGray(0, 0, color.Gray{Y: level})
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, picture); err != nil {
		t.Fatal(err)
	}
	return encoded.Bytes()
}

func dressedCharX(t *testing.T) (format.ExportWork, map[string][]byte) {
	t.Helper()
	members := map[string][]byte{
		"assets/icon/image/main.png": shade(t, 1), "assets/icon/image/winter.png": shade(t, 2),
		"assets/icon/image/old.png": shade(t, 3), "assets/icon/image/plain.png": shade(t, 4),
		"assets/icon/image/broken.avif": []byte("not a picture"), lumiverseModulesEntry: []byte(dressedModules),
	}
	file := charxWithMembers(t, dressedCard, members)
	parsed := resolveAndParse(t, file)
	work := exportWorkOf(parsed)
	work.Images = make(map[uuid.UUID]format.ExportMedia)
	names := make(map[uint32]string)
	for _, one := range file.Images {
		names[one.ID] = one.Location.Name
	}
	var looks part.ImageSet
	for _, one := range parsed.Media {
		picture := held(pngMediaType, members[names[one.ImageID]])
		if one.Look == nil {
			work.Cover = picture
			continue
		}
		item := part.ImageItem{ID: uuid.New(), MediaID: uuid.New(), Name: one.Name, Look: one.Look}
		looks.Images = append(looks.Images, item)
		work.Images[item.MediaID] = *picture
	}
	work.Parts = append(work.Parts, part.Part{ID: uuid.New(), Type: part.TypeImageSet, Role: part.RoleLooks, Content: looks})
	return work, members
}

func sameJSON(t *testing.T, got, want []byte) bool {
	t.Helper()
	var is, was any
	if json.Unmarshal(got, &is) != nil || json.Unmarshal(want, &was) != nil {
		t.Fatalf("not JSON: %s, %s", got, want)
	}
	return reflect.DeepEqual(is, was)
}

func TestLooksComeBackWhole(t *testing.T) {
	t.Parallel()
	work, members := dressedCharX(t)
	files := archiveEntries(t, wholeFile(t, write(t, CharXModule{}, work)))
	for name, data := range members {
		if name == lumiverseModulesEntry && !sameJSON(t, files[name], data) {
			t.Errorf("modules = %s, want %s", files[name], data)
		}
		if name != lumiverseModulesEntry && !bytes.Equal(files[name], data) {
			t.Errorf("%s did not come back", name)
		}
	}
	if len(files) != len(members)+1 {
		t.Errorf("the archive holds %d files, want each once", len(files))
	}
	if records := writtenBody(t, files[cardEntry], V3)["assets"]; !bytes.Contains(records, []byte("winter.png")) {
		t.Errorf("the card's file list lost a look: %s", records)
	}
}

func TestLooksFollowMovedGreetings(t *testing.T) {
	t.Parallel()
	work, _ := dressedCharX(t)
	greetings := greetingsIn(work.Parts)
	slices.Reverse(greetings)
	files := archiveEntries(t, wholeFile(t, write(t, CharXModule{}, work)))
	bindings := keys.Object(keys.Object(files[lumiverseModulesEntry])[bindingsKey])
	for id, want := range map[string]int{mainLook: 1, "winter": 1, "old": 0} {
		if at, _ := boundGreeting(keys.Object(bindings[id])); at != want {
			t.Errorf("%s opens with greeting %d, want %d", id, at, want)
		}
	}
	greetings = append(greetings, part.TextItem{ID: uuid.New(), Text: "New"})
	for at := range work.Parts {
		if work.Parts[at].Role == part.RoleGreetings {
			work.Parts[at].Content = part.TextSet{Texts: greetings[1:]}
		}
	}
	files = archiveEntries(t, wholeFile(t, write(t, CharXModule{}, work)))
	bindings = keys.Object(keys.Object(files[lumiverseModulesEntry])[bindingsKey])
	if _, bound := boundGreeting(keys.Object(bindings["old"])); bound {
		t.Errorf("a look still names a removed greeting: %s", bindings["old"])
	}
}

func TestLooseLookTextIsNamed(t *testing.T) {
	t.Parallel()
	work, _ := dressedCharX(t)
	held := slices.IndexFunc(work.Preserved, func(row format.Remainder) bool { return HoldsLookText(row.Namespace) })
	if loose := LooseTexts(work.Preserved[held].Namespace, work.Preserved[held].Payload, work.Parts); !slices.Equal(loose, []string{"Unused (Description)"}) {
		t.Errorf("loose text = %v, want only the one no look wears", loose)
	}
}
