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

func setLooks(work format.ExportWork, change func([]part.ImageItem) []part.ImageItem) {
	for at := range work.Parts {
		if set, ok := work.Parts[at].Content.(part.ImageSet); ok && work.Parts[at].Role == part.RoleLooks {
			work.Parts[at].Content = part.ImageSet{Images: change(slices.Clone(set.Images))}
		}
	}
}

func writtenLumiverse(t *testing.T, work format.ExportWork) (modules, map[string][]byte) {
	t.Helper()
	files := archiveEntries(t, wholeFile(t, write(t, CharXModule{}, work)))
	return keys.Object(files[lumiverseModulesEntry]), files
}

func TestEditedLookTextReplacesOld(t *testing.T) {
	t.Parallel()
	work, _ := dressedCharX(t)
	setLooks(work, func(looks []part.ImageItem) []part.ImageItem {
		winter, old := *looks[0].Look, *looks[2].Look
		winter.Description, winter.Scenario = "Wrapped in silk", "The road is back"
		old.Description, old.Greeting = "Nobody wears this", nil
		looks[0].Look, looks[2].Look = &winter, &old
		return looks
	})
	written, _ := writtenLumiverse(t, work)
	for id, want := range map[string]string{"winter": "Wrapped in silk", "old": "Nobody wears this"} {
		if got := written.boundText("description", written.binding(id)["description"]); got != want {
			t.Errorf("%s describes %q, want %q", id, got, want)
		}
	}
	if texts := written.textsFor("description"); len(texts) != 2 {
		t.Errorf("descriptions = %+v, want no old text and no copies", texts)
	}
	if want := []lookText{{ID: "snowed", Label: "Snowed in", Content: "The road is back"}}; !slices.Equal(written.textsFor("scenario"), want) {
		t.Errorf("scenarios = %+v, want %+v", written.textsFor("scenario"), want)
	}
	if _, bound := boundGreeting(written.binding("old")); bound {
		t.Error("a look kept the greeting taken from it")
	}
	card := writtenBody(t, wholeFile(t, write(t, CCv3Module{}, withoutPictures(work))), V3)
	if bytes.Contains(card[extensionsKey], []byte("Wrapped in wool")) {
		t.Errorf("the card still has the old text: %s", card[extensionsKey])
	}
}

func withoutPictures(work format.ExportWork) format.ExportWork {
	work.Cover = nil
	return work
}

func TestRemovedLookLeavesFile(t *testing.T) {
	t.Parallel()
	work, members := dressedCharX(t)
	work.Preserved = append(work.Preserved, memberRow("assets/icon/image/broken.avif", members["assets/icon/image/broken.avif"]))
	setLooks(work, func([]part.ImageItem) []part.ImageItem { return nil })
	written, files := writtenLumiverse(t, work)
	if files["assets/icon/image/winter.png"] != nil {
		t.Error("the picture of a removed look is still in the file")
	}
	if looks := written.looks(); len(looks) != 1 || looks[0].ID != "broken" {
		t.Errorf("looks = %+v, want only the one that can't be opened", looks)
	}
	if left := written.bindings(); len(left) != 1 || left[mainLook] == nil {
		t.Errorf("bindings = %v, want only the main look's", left)
	}
	if want := []lookText{{ID: "spare", Label: "Unused", Content: "Nobody wears this"}}; !slices.Equal(written.textsFor("description"), want) {
		t.Errorf("descriptions = %+v, want %+v", written.textsFor("description"), want)
	}
}

func TestAddedLookIsWritten(t *testing.T) {
	t.Parallel()
	work := exportWorkOf(resolveAndParse(t, charxWithMembers(t, dressedCard, nil)))
	work.Preserved = append(work.Preserved, format.Remainder{
		Owner: format.OwnerWork, Namespace: alternateFieldsKey,
		Payload: []byte(`{"description":[{"id":"spare","label":"Unused","content":"Nobody wears this"}]}`),
	})
	greetings := greetingsIn(work.Parts)
	item := part.ImageItem{ID: uuid.New(), MediaID: uuid.New(), Look: &part.Look{Description: "Older now", Greeting: &greetings[2].ID}}
	cover := part.ImageItem{ID: uuid.New(), MediaID: uuid.New(), Name: "Spring", Look: &part.Look{}}
	work.Images = map[uuid.UUID]format.ExportMedia{item.MediaID: *held(pngMediaType, shade(t, 5)), cover.MediaID: *held(pngMediaType, shade(t, 6))}
	work.Parts = append(work.Parts, part.Part{
		ID: uuid.New(), Type: part.TypeImageSet, Role: part.RoleLooks, Content: part.ImageSet{Images: []part.ImageItem{item, cover}},
	})
	written, files := writtenLumiverse(t, work)
	looks := written.looks()
	if len(looks) != 2 || looks[0].Label != "Look 2" || looks[1].Label != "Spring" || !bytes.Equal(files[looks[0].Path], shade(t, 5)) {
		t.Fatalf("looks = %+v, want both with a name and a picture", looks)
	}
	binding := written.binding(looks[0].ID)
	if at, _ := boundGreeting(binding); at != 2 || written.boundText("description", binding["description"]) != "Older now" {
		t.Errorf("the look opens with greeting %d and %s", at, binding["description"])
	}
	for _, id := range []string{mainLook, looks[1].ID} {
		if back := written.binding(id); !keys.IsNull(back["description"]) || !keys.IsNull(back[greetingKey]) {
			t.Errorf("%s doesn't go back to the main text: %v", id, back)
		}
	}
	if texts := written.textsFor("description"); len(texts) != 2 || texts[0].ID != "spare" {
		t.Errorf("descriptions = %+v, want the card's own text kept", texts)
	}
}

func TestLooseLookTextIsNamed(t *testing.T) {
	t.Parallel()
	work, _ := dressedCharX(t)
	namespace := MemberNamespace + lumiverseModulesEntry
	want := []LooseText{{Role: part.RoleDescription, Name: "Unused", Text: "Nobody wears this"}}
	if loose := LooseTexts(namespace, work.Preserved, work.Parts); !slices.Equal(loose, want) {
		t.Errorf("loose text = %+v, want only the one no look wears", loose)
	}
	setLooks(work, func(looks []part.ImageItem) []part.ImageItem {
		looks[3].Look = &part.Look{FileID: looks[3].Look.FileID, Description: want[0].Text}
		return looks[3:]
	})
	if loose := LooseTexts(namespace, work.Preserved, work.Parts); len(loose) != 0 {
		t.Errorf("loose text = %+v, want none once a look wears it", loose)
	}
}

func TestOtherLooksGoBackToMainText(t *testing.T) {
	t.Parallel()
	work, _ := dressedCharX(t)
	setLooks(work, func(looks []part.ImageItem) []part.ImageItem {
		look := *looks[3].Look
		look.Description, look.Personality = "Plain clothes", "Restless"
		looks[3].Look = &look
		return looks
	})
	written, _ := writtenLumiverse(t, work)
	for id, key := range map[string]string{mainLook: "description", "old": "personality", "winter": "personality"} {
		if back := written.binding(id); !keys.IsNull(back[key]) {
			t.Errorf("%s keeps the %s of the look before it: %v", id, key, back)
		}
	}
}

func TestTextOfMissingLookStays(t *testing.T) {
	t.Parallel()
	work := exportWorkOf(resolveAndParse(t, charxWithMembers(t, dressedCard, map[string][]byte{
		"assets/icon/image/main.png": shade(t, 1), "assets/icon/image/plain.png": shade(t, 4), lumiverseModulesEntry: []byte(dressedModules),
	})))
	item := part.ImageItem{ID: uuid.New(), MediaID: uuid.New(), Name: "Plain", Look: &part.Look{FileID: "plain"}}
	work.Images = map[uuid.UUID]format.ExportMedia{item.MediaID: *held(pngMediaType, shade(t, 4))}
	work.Parts = append(work.Parts, part.Part{
		ID: uuid.New(), Type: part.TypeImageSet, Role: part.RoleLooks, Content: part.ImageSet{Images: []part.ImageItem{item}},
	})
	written, files := writtenLumiverse(t, work)
	if got := written.boundText("scenario", written.binding("winter")["scenario"]); got != "The road is gone" {
		t.Errorf("the text of a look with no picture = %q", got)
	}
	if bytes.Contains(files[cardEntry], []byte(missingLooksKey)) {
		t.Error("the note about missing looks went into the card")
	}
}

func TestChangedCoverOfSharedPicture(t *testing.T) {
	t.Parallel()
	work, _ := dressedCharX(t)
	for at, row := range work.Preserved {
		if row.Namespace == MemberNamespace+lumiverseModulesEntry {
			work.Preserved[at] = memberRow(lumiverseModulesEntry, bytes.ReplaceAll([]byte(dressedModules), []byte("old.png"), []byte("winter.png")))
		}
	}
	changed := *held(pngMediaType, shade(t, 9))
	changed.Added = format.Digest{9}
	setLooks(work, func(looks []part.ImageItem) []part.ImageItem {
		work.Images[looks[2].MediaID] = changed
		return looks
	})
	written, files := writtenLumiverse(t, work)
	for at, want := range map[int][]byte{0: shade(t, 2), 2: shade(t, 9)} {
		if look := written.looks()[at]; !bytes.Equal(files[look.Path], want) {
			t.Errorf("%s has the wrong picture at %s", look.Label, look.Path)
		}
	}
}
