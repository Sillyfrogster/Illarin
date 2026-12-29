package character

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"maps"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
)

const lumiverseModules = `{"version":1,
	"regex_scripts":[{"name":"Hide the ledger","find_regex":"<ledger>","flags":"gi","replace_string":"",
		"placement":["ai_output"],"target":["response"],"disabled":false,"sort_order":0,"max_depth":6}],
	"alternate_fields":{"description":[{"id":"later","content":"Years later"}]},
	"avatar_bindings":{"day":{"greeting_index":0}},
	"alternate_avatars":[{"id":"day","path":"assets/icon/image/day.png"}],
	"world_books":[{"name":"The library","entries":[
		{"key":["tower"],"comment":"Bell tower","content":"It rings.","folder":"Places","tags":["bells"],
			"position":4,"depth":2,"role":"user","order_value":90,"disabled":true}]}]}`

const cardWithBook = `{"spec":"chara_card_v3","spec_version":"3.0","data":{
	"name":"Ana","nickname":"Annie","description":"Quiet","first_mes":"Hello",
	"character_book":{"entries":[{"keys":["tower"],"comment":"Bell tower","content":"It rings."}]}}}`

func lumiverseCharX(t *testing.T) format.Parsed {
	t.Helper()
	return resolveAndParse(t, charxWithMembers(t, cardWithBook, map[string][]byte{
		lumiverseModulesEntry: []byte(lumiverseModules),
	}))
}

func TestLumiverseCharXComesBack(t *testing.T) {
	t.Parallel()
	written := write(t, CharXModule{}, exportWorkOf(lumiverseCharX(t)))

	held := keys.Object(archiveEntry(t, wholeFile(t, written), lumiverseModulesEntry))
	original := keys.Object([]byte(lumiverseModules))
	for _, key := range []string{"alternate_fields", "alternate_avatars", "avatar_bindings"} {
		if string(mustCompact(t, held[key])) != string(mustCompact(t, original[key])) {
			t.Errorf("%s = %s, want it unchanged", key, held[key])
		}
	}
	entry := firstOf(t, keys.Object(firstRaw(t, held["world_books"]))["entries"])
	want := firstOf(t, keys.Object(firstRaw(t, original["world_books"]))["entries"])
	script, wantScript := firstOf(t, held[scriptsKey]), firstOf(t, original[scriptsKey])
	for _, pair := range []struct{ got, want map[string]json.RawMessage }{{entry, want}, {script, wantScript}} {
		for key, value := range pair.want {
			if string(mustCompact(t, pair.got[key])) != string(mustCompact(t, value)) {
				t.Errorf("%s = %s, want %s", key, pair.got[key], value)
			}
		}
	}
}

func TestCardCarriesLumiverseParts(t *testing.T) {
	t.Parallel()
	body := writtenBody(t, write(t, CCv3Module{}, exportWorkOf(lumiverseCharX(t))).Body, V3)
	extensions := keys.Object(body[extensionsKey])

	tavern := firstOf(t, extensions[scriptsKey])
	if string(tavern["findRegex"]) != string(keys.Must("/<ledger>/gi")) ||
		string(tavern["markdownOnly"]) != "false" || string(tavern["promptOnly"]) != "false" {
		t.Errorf("SillyTavern's script = %s, want the same pattern changing the message itself", extensions[scriptsKey])
	}
	lumiverse := firstOf(t, keys.Object(extensions[modulesKey])[scriptsKey])
	if string(lumiverse["target"]) != `["response"]` || string(lumiverse["flags"]) != `"gi"` {
		t.Errorf("Lumiverse's script = %v, want its own fields", lumiverse)
	}
	if !strings.Contains(string(extensions[alternateFieldsKey]), "Years later") {
		t.Errorf("alternate fields = %s, want them in the card", extensions[alternateFieldsKey])
	}
	entry := firstOf(t, keys.Object(body[bookKey])["entries"])
	placed := keys.Object(entry[extensionsKey])
	if string(placed["position"]) != "4" || string(placed["depth"]) != "2" || string(placed["role"]) != "1" {
		t.Errorf("entry extensions = %s, want the place SillyTavern reads", entry[extensionsKey])
	}
}

func TestCardLossesAreCounted(t *testing.T) {
	t.Parallel()
	registry := format.NewRegistry()
	for _, module := range Modules() {
		if err := registry.Register(module); err != nil {
			t.Fatal(err)
		}
	}
	parsed := lumiverseCharX(t)
	counts := make(map[string]map[string]int)
	for _, offered := range registry.OfferedFormats(format.CapabilitySubject{
		Type: Type, OriginalFormat: CharX, Parts: parsed.Parts, Preserved: parsed.Remainder,
	}) {
		counts[offered.Format] = make(map[string]int)
		for _, lost := range offered.Losses() {
			counts[offered.Format][lost.Label] = lost.Sample.Count
		}
	}
	if len(counts[CharX]) != 0 {
		t.Errorf("CharX losses = %v, want none", counts[CharX])
	}
	want := map[string]int{"Lorebook folders and tags": 1, "Other covers": 1, "Extra app settings": 1}
	if !maps.Equal(counts[V3], want) {
		t.Errorf("V3 losses = %v, want %v", counts[V3], want)
	}
	if want["Other card details"] = 1; !maps.Equal(counts[V2], want) {
		t.Errorf("V2 losses = %v, want %v with the nickname counted", counts[V2], want)
	}
}

func TestNullFieldsCanBeWritten(t *testing.T) {
	t.Parallel()
	parsed := resolveAndParse(t, jsonCard(t, `{"spec":"chara_card_v3","spec_version":"3.0","data":{
		"name":"Ana","description":"Quiet","first_mes":"Hello",
		"extensions":{"lumiverse_modules":null,"regex_scripts":[{"scriptName":"Trim","findRegex":"a"}]},
		"character_book":{"entries":[{"keys":["a"],"content":"x","case_sensitive":true,"extensions":null}]}}}`))
	for _, module := range Modules() {
		write(t, module.(format.Writer), exportWorkOf(parsed))
	}
}

func TestEmptyScriptListHidesNothing(t *testing.T) {
	t.Parallel()
	const tavern, lumiverse = `[{"scriptName":"Trim","findRegex":"a"}]`, `[{"name":"Trim","find_regex":"a"}]`
	card := func(extensions string) string {
		return `{"spec":"chara_card_v3","spec_version":"3.0","data":{"name":"Ana","description":"Quiet",
			"first_mes":"Hello","extensions":` + extensions + `}}`
	}
	for name, file := range map[string]format.Inspection{
		"SillyTavern's only": jsonCard(t, card(`{"regex_scripts":`+tavern+`}`)),
		"empty in the card":  jsonCard(t, card(`{"regex_scripts":[],"lumiverse_modules":{"regex_scripts":`+lumiverse+`}}`)),
		"empty in a CharX": charxWithMembers(t, card(`{"regex_scripts":`+tavern+`}`), map[string][]byte{
			lumiverseModulesEntry: []byte(`{"version":1,"regex_scripts":[]}`),
		}),
	} {
		content, _ := elementContent(resolveAndParse(t, file).Parts, part.RoleRegexScripts)
		if list, _ := content.(part.ScriptList); len(list.Scripts) != 1 || list.Scripts[0].Name != "Trim" {
			t.Errorf("%s: read %+v, want the one script", name, content)
		}
	}
}

func TestEditReachesLumiverseLorebook(t *testing.T) {
	t.Parallel()
	card := strings.Replace(cardWithBook, `"It rings."`, `"Changed elsewhere."`, 1)
	parsed := resolveAndParse(t, charxWithMembers(t, card, map[string][]byte{
		lumiverseModulesEntry: []byte(lumiverseModules),
	}))
	for index, one := range parsed.Parts {
		if table, held := one.Content.(part.EntryTable); held {
			table.Entries[0].Text = "It is silent."
			parsed.Parts[index].Content = table
		}
	}
	written := write(t, CharXModule{}, exportWorkOf(parsed))
	held := keys.Object(archiveEntry(t, wholeFile(t, written), lumiverseModulesEntry))
	for name, book := range map[string]string{
		"Lumiverse's": string(held[booksKey]), "the card's": string(archiveEntry(t, wholeFile(t, written), cardEntry)),
	} {
		if !strings.Contains(book, "It is silent.") || !strings.Contains(book, "Changed elsewhere.") {
			t.Errorf("%s lorebook = %s, want the edit and the card's own entry", name, book)
		}
	}
}

func TestRemovedExpressionsAreUnlisted(t *testing.T) {
	t.Parallel()
	work := exportWorkOf(resolveAndParse(t, charxWithMembers(t, cardWithBook, map[string][]byte{
		lumiverseModulesEntry: []byte(`{"version":1,"expressions":{"enabled":true,"mappings":{"joy":"assets/joy.png"}}}`),
		"assets/joy.png":      testPNG(t),
	})))
	work.Parts = slices.DeleteFunc(work.Parts, func(one part.Part) bool { return one.Role == part.RoleExpressions })
	written := write(t, CharXModule{}, work)
	if held := archiveEntry(t, wholeFile(t, written), lumiverseModulesEntry); bytes.Contains(held, []byte("joy")) {
		t.Errorf("modules = %s, want no removed expression", held)
	}
}

func TestExampleChatsKeepSpacing(t *testing.T) {
	t.Parallel()
	for _, sample := range []string{
		"<START>\r\n{{user}}: Open?\r\n\r\n    She waits.\r\n<START>\r\n{{char}}:No.\r\n",
		"{{user}}: No marker\n\n\n{{char}}:   Late.",
		"<START>\n{{user}}: Hi\n{{char}}: Hello",
		": odd line\n<start>\n",
	} {
		body := string(keys.Must(sample))
		parsed := resolveAndParse(t, jsonCard(t, `{"spec":"chara_card_v2","spec_version":"2.0","data":{
			"name":"Ana","description":"Quiet","first_mes":"Hello","mes_example":`+body+`}}`))
		written := writtenBody(t, write(t, CCv2Module{}, exportWorkOf(parsed)).Body, V2)
		if got := text(t, written[dialogueKey]); got != sample {
			t.Errorf("example chats = %q, want %q", got, sample)
		}
	}
}

func TestMovingCoverHasStillCopy(t *testing.T) {
	t.Parallel()
	moving := movingPNG(t)
	work := format.ExportWork{
		Type: Type, Header: format.Header{Name: "Ana"},
		Parts: []part.Part{prose(part.RoleDescription, "Quiet"), greetings("Hello")},
		Cover: held(pngMediaType, moving),
	}
	written := write(t, CharXModule{}, work)
	if !bytes.Equal(archiveEntry(t, wholeFile(t, written), coverEntry), moving) {
		t.Error("the moving cover changed")
	}
	if still := archiveEntry(t, wholeFile(t, written), stillCoverEntry); !bytes.Equal(still, testPNG(t)) {
		t.Error("the still copy is not the cover's first picture")
	}
	if card := write(t, CCv2Module{}, work); !bytes.Contains(card.Body, []byte(animationControl)) {
		t.Error("a V2 card's cover stopped moving")
	}

	file := inspect(t, wholeFile(t, written), "ana.charx")
	parsed := resolveAndParse(t, file)
	if len(parsed.Media) != 1 || parsed.Media[0].Role != media.Avatar {
		t.Fatalf("read %+v, want one cover", parsed.Media)
	}
	for _, picture := range file.Images {
		if picture.ID == parsed.Media[0].ImageID && picture.Location.Name != coverEntry {
			t.Errorf("the cover is %s, want the moving one", picture.Location.Name)
		}
	}
	if _, kept := namespaces(parsed)[MemberNamespace+stillCoverEntry]; kept {
		t.Error("the still copy was kept as an extra file")
	}
}

func TestJPEGCoverBecomesEightBitPNG(t *testing.T) {
	t.Parallel()
	var picture bytes.Buffer
	if err := jpeg.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 4, 2)), nil); err != nil {
		t.Fatal(err)
	}
	written := write(t, CCv2Module{}, format.ExportWork{
		Type: Type, Header: format.Header{Name: "Ana"},
		Parts: []part.Part{prose(part.RoleDescription, "Quiet"), greetings("Hello")},
		Cover: held("image/jpeg", picture.Bytes()),
	})
	config, kind, err := image.DecodeConfig(bytes.NewReader(wholeFile(t, written)))
	if err != nil || kind != "png" || config.Width != 4 {
		t.Fatalf("wrote a %q picture %d wide, error %v; want the cover as a PNG", kind, config.Width, err)
	}
	if config.ColorModel == color.RGBA64Model || config.ColorModel == color.NRGBA64Model {
		t.Error("the cover was written as 16-bit color")
	}
	if len(cardChunks(t, wholeFile(t, written))) == 0 {
		t.Error("the picture holds no card")
	}
}

func movingPNG(t *testing.T) []byte {
	t.Helper()
	still := testPNG(t)
	header := still[:33]
	end := bytes.LastIndex(still, []byte("IEND")) - 4
	control := make([]byte, 26)
	control[7], control[11] = 4, 2
	return bytes.Join([][]byte{
		header, pngChunk(animationControl, []byte{0, 0, 0, 2, 0, 0, 0, 0}), pngChunk("fcTL", control),
		still[33:end], pngChunk("fcTL", control), pngChunk("fdAT", []byte{0, 0, 0, 2}), still[end:],
	}, nil)
}

func firstRaw(t *testing.T, raw json.RawMessage) json.RawMessage {
	t.Helper()
	var listed []json.RawMessage
	if err := json.Unmarshal(raw, &listed); err != nil || len(listed) == 0 {
		t.Fatalf("read a list from %s: %v", raw, err)
	}
	return listed[0]
}

func firstOf(t *testing.T, raw json.RawMessage) map[string]json.RawMessage {
	t.Helper()
	return keys.Object(firstRaw(t, raw))
}

func mustCompact(t *testing.T, raw json.RawMessage) []byte {
	t.Helper()
	return keys.Must(compact(t, raw))
}
