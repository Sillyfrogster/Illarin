package preset

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
)

func TestASchemaVersionIsAMarkerAndNeverAnUnsupportedVersion(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name      string
		body      string
		matchedBy string
	}{
		{name: "schema version 1", body: `{"schemaVersion": 1, "blocks": []}`, matchedBy: LumiverseID},
		{name: "schema version 2", body: `{"schemaVersion": 2, "blocks": []}`, matchedBy: LumiverseID},
		{name: "a whole preset", body: lumiversePreset, matchedBy: LumiverseID},
	} {
		t.Run(test.name, func(t *testing.T) {
			file := document(t, test.body)
			resolution, matched, err := testRegistry(t).Resolve(file)
			if err != nil {
				t.Fatalf("resolve: %v", err)
			}
			matchedBy := ""
			if matched {
				matchedBy = resolution.Module.ID()
			}
			if matchedBy != test.matchedBy {
				t.Fatalf("matched by %q, want %q", matchedBy, test.matchedBy)
			}
			if !matched {
				return
			}
			if _, err := resolution.Module.Parse(
				context.Background(), file, resolution.Match,
			); err != nil {
				t.Fatalf("parse: %v", err)
			}
		})
	}

	t.Run("a marker outside the set", func(t *testing.T) {
		_, matched, err := testRegistry(t).Resolve(document(t, `{"schemaVersion": 3, "blocks": []}`))
		if matched {
			t.Fatal("a marker outside the set was matched")
		}
		if !errors.Is(err, format.ErrUnsupportedFormat) {
			t.Fatalf("resolve error = %v, want an unsupported format", err)
		}
		if !strings.Contains(err.Error(), LumiverseID) ||
			!strings.Contains(err.Error(), "3") {
			t.Errorf("resolve error = %v, want the format and the marker named", err)
		}
		if reason, classified := format.FailureOf(err); classified &&
			reason == format.FailureUnsupportedVersion {
			t.Error("a marker was treated as a format version that could be unsupported")
		}
	})
}

func TestReadingALumiversePresetFillsTheRolesAndKeepsTheRest(t *testing.T) {
	t.Parallel()
	parsed := parse(t, lumiversePreset)
	if parsed.Type != Type || parsed.Format != LumiverseID {
		t.Fatalf("parsed type %q format %q", parsed.Type, parsed.Format)
	}
	if parsed.Header.Name != "Quiet Room" || parsed.Header.WorkVersion != "1.2" {
		t.Errorf("header = %+v, want the preset's own name and version", parsed.Header)
	}
	if parsed.Header.Blurb != "A calm narrator with a short leash." {
		t.Errorf("blurb = %q, want the preset's description", parsed.Header.Blurb)
	}

	list := promptList(t, parsed.Elements)
	if len(list.Groups) != 1 || list.Groups[0].Name != "Core" {
		t.Fatalf("headings = %+v, want the one the file carries", list.Groups)
	}
	if len(list.Fragments) != 2 {
		t.Fatalf("read %d fragments, want 2", len(list.Fragments))
	}
	first, second := list.Fragments[0], list.Fragments[1]
	if first.Name != "House rules" || first.Text != "Write plainly." ||
		first.Role != block.PromptSystem || !first.Enabled ||
		first.Placement != block.BeforeHistory {
		t.Errorf("first fragment = %+v", first)
	}
	if first.GroupID == nil || *first.GroupID != list.Groups[0].ID {
		t.Error("the fragment naming a heading did not land under it")
	}
	if second.GroupID == nil || *second.GroupID != list.Groups[0].ID {
		t.Error("the fragment with no heading key did not take the heading above it")
	}
	if second.Marker != "chat_history" || second.Enabled ||
		second.Placement != block.InHistory || second.Depth == nil || *second.Depth != 2 {
		t.Errorf("second fragment = %+v", second)
	}

	schema := variableSchema(t, parsed.Elements)
	if len(schema.Variables) != 1 {
		t.Fatalf("read %d variables, want 1", len(schema.Variables))
	}
	variable := schema.Variables[0]
	if variable.Name != "tone" || variable.Widget != block.WidgetSelect ||
		variable.FragmentID == nil || *variable.FragmentID != first.ID {
		t.Errorf("variable = %+v, want it on the fragment it belongs to", variable)
	}
	if len(variable.Options) != 2 || variable.Options[0].Key != "soft" ||
		variable.Options[0].Value != "gentle and unhurried" {
		t.Errorf("choices = %+v, want the key and the text apart", variable.Options)
	}
	if variable.Default == nil || *variable.Default.Text != "soft" {
		t.Errorf("default = %+v, want the choice the file names", variable.Default)
	}
	if variable.Value == nil || *variable.Value.Text != "sharp" {
		t.Errorf("saved choice = %+v, want the one the creator saved", variable.Value)
	}

	samplers := settingGroup(t, parsed.Elements, block.RoleSamplerSettings)
	if len(samplers.Settings) != 2 {
		t.Fatalf("read %d samplers, want the two names this app has", len(samplers.Settings))
	}
	byName := make(map[string]block.Setting)
	for _, setting := range samplers.Settings {
		byName[setting.Name] = setting
	}
	if value := byName["temperature"].Value; value == nil || *value.Number != 0.8 {
		t.Errorf("temperature = %+v, want the file's own", value)
	}
	if byName["topP"].Value != nil {
		t.Error("a slot the file wrote as nothing was read as a value")
	}
	if _, read := byName["top_p"]; read {
		t.Error("the module read a name belonging to the other preset format")
	}

	if texts := textSet(t, parsed.Elements); len(texts.Texts) != 2 {
		t.Errorf("nudges = %+v, want the two the file carries", texts.Texts)
	}
	list2 := scriptList(t, parsed.Elements)
	if len(list2.Scripts) != 1 {
		t.Fatalf("read %d scripts, want 1", len(list2.Scripts))
	}
	script := list2.Scripts[0]
	if !script.Enabled {
		t.Error("a script the file did not disable came out switched off")
	}
	if script.Find != `/\*+/g` || script.Replace != "" || !script.RunOnEdit ||
		script.MinDepth == nil || *script.MinDepth != 1 {
		t.Errorf("script = %+v", script)
	}
	if !reflect.DeepEqual(script.Targets, []block.ScriptTarget{block.TargetModelOutput}) ||
		!reflect.DeepEqual(script.Affects, []block.ScriptEffect{block.EffectDisplay}) {
		t.Errorf("script runs over %v and changes %v", script.Targets, script.Affects)
	}

	body := preservedPayload(t, parsed.Remainder, format.OwnerWork, lumiverseNamespace)
	for _, key := range []string{"id", "coverUrl", "isDefault", "modelProfiles", "customBody"} {
		if _, held := body[key]; !held {
			t.Errorf("the preset's %s was not preserved", key)
		}
	}
	var samplerLeftovers map[string]json.RawMessage
	if err := json.Unmarshal(body["samplerOverrides"], &samplerLeftovers); err != nil {
		t.Fatalf("read the preserved samplers: %v", err)
	}
	if _, held := samplerLeftovers["top_p"]; !held {
		t.Error("a settings name this app does not read was dropped rather than preserved")
	}
	if _, held := preserved(parsed.Remainder, format.OwnerWork, "risuai"); !held {
		t.Error("the extensions namespace was not preserved as its own namespace")
	}
}

func TestReadingLumiverseScriptsBundledOnlyUnderExtensions(t *testing.T) {
	t.Parallel()
	parsed := parse(t, `{
		"schemaVersion": 1,
		"name": "Bundled scripts",
		"blocks": [],
		"extensions": {
			"regex_scripts": [{
				"name": "Scene parser",
				"description": "Format a scene card",
				"find_regex": "<scene>(.*?)</scene>",
				"replace_string": "$1",
				"flags": "gis",
				"placement": ["ai_output"],
				"target": ["display", "prompt"],
				"min_depth": null,
				"max_depth": null,
				"trim_strings": [],
				"run_on_edit": true,
				"disabled": false,
				"scope": "global",
				"script_id": "scene-parser"
			}],
			"another_extension": {"kept": true}
		}
	}`)

	list := scriptList(t, parsed.Elements)
	if len(list.Scripts) != 1 {
		t.Fatalf("read %d bundled scripts, want 1", len(list.Scripts))
	}
	script := list.Scripts[0]
	if script.Name != "Scene parser" || script.Find != "<scene>(.*?)</scene>" ||
		script.Replace != "$1" || script.Flags != "gis" || !script.Enabled || !script.RunOnEdit {
		t.Errorf("script = %+v", script)
	}
	if !reflect.DeepEqual(script.Targets, []block.ScriptTarget{block.TargetModelOutput}) ||
		!reflect.DeepEqual(script.Affects, []block.ScriptEffect{block.EffectDisplay, block.EffectPrompt}) {
		t.Errorf("script runs over %v and changes %v", script.Targets, script.Affects)
	}
	if _, held := preserved(parsed.Remainder, format.OwnerWork, "another_extension"); !held {
		t.Error("a neighbouring extension was dropped")
	}
	if _, held := preserved(parsed.Remainder, format.OwnerWork, lvScripts); held {
		t.Error("the bundled script list was preserved as opaque data instead of being read")
	}

	written := write(t, LumiverseModule{}, parsed)
	var body map[string]json.RawMessage
	if err := json.Unmarshal(written.Body, &body); err != nil {
		t.Fatalf("read the written preset: %v", err)
	}
	var top []map[string]json.RawMessage
	if err := json.Unmarshal(body[lvScripts], &top); err != nil || len(top) != 1 {
		t.Fatalf("top-level scripts = %s, error = %v", body[lvScripts], err)
	}
	extensions := keys.Object(body[lvExtensions])
	if string(extensions[lvScripts]) != string(body[lvScripts]) {
		t.Error("the writer did not mirror the bundled scripts for both Lumiverse layouts")
	}
	if string(top[0]["scope"]) != `"global"` || string(top[0]["script_id"]) != `"scene-parser"` ||
		string(top[0]["min_depth"]) != "null" || string(top[0]["max_depth"]) != "null" {
		t.Errorf("script-specific preserved fields = %s", body[lvScripts])
	}
}

func TestWritingARestoredPromptLeavesNoPrivatePromptMarker(t *testing.T) {
	t.Parallel()
	parsed := parse(t, lumiversePreset)
	list := promptList(t, parsed.Elements)
	const restored = "Sent only to an allowed app."
	list.Fragments[0].Text = restored
	list.Fragments[0].Private = true
	for index := range parsed.Elements {
		if parsed.Elements[index].Role == block.RolePromptFragments {
			parsed.Elements[index].Content = list
			break
		}
	}

	written := write(t, LumiverseModule{}, parsed)
	if !strings.Contains(string(written.Body), restored) {
		t.Fatal("the writer did not receive the restored prompt text")
	}
	if strings.Contains(string(written.Body), `"private"`) {
		t.Fatal("the artifact contained Illarin's private prompt marker")
	}
}

func TestReadingAKeyedPrivatePromptSeparatesItsText(t *testing.T) {
	t.Parallel()
	const privateText = "Private publisher prompt\nwith exact whitespace. "
	parsed := parse(t, `{
		"schemaVersion": 1,
		"name": "Private prompt preset",
		"blocks": [
			{
				"id": "public",
				"name": "Public",
				"role": "system",
				"content": "Visible text.",
				"enabled": true
			},
			{
				"id": "private",
				"name": "Private",
				"role": "system",
				"content": "Private publisher prompt\nwith exact whitespace. ",
				"enabled": true,
				"sealed": true,
				"sealedKey": "dialogue.frame"
			}
		]
	}`)

	list := promptList(t, parsed.Elements)
	if len(list.Fragments) != 2 {
		t.Fatalf("read %d fragments, want 2", len(list.Fragments))
	}
	public, privateFragment := list.Fragments[0], list.Fragments[1]
	if public.Private || public.Text != "Visible text." {
		t.Errorf("public fragment = %+v", public)
	}
	if !privateFragment.Private || privateFragment.Text != "" {
		t.Errorf("private stub = %+v, want a private fragment with no public text", privateFragment)
	}
	if len(parsed.PrivatePrompts) != 1 {
		t.Fatalf("private prompts = %d, want 1", len(parsed.PrivatePrompts))
	}
	private := parsed.PrivatePrompts[0]
	if private.FragmentID != privateFragment.ID || private.SourceKey != "dialogue.frame" ||
		private.Text != privateText || private.ReuseExisting {
		t.Errorf("private prompt = %+v", private)
	}

	list.Fragments[1].Text = private.Text
	for index := range parsed.Elements {
		if parsed.Elements[index].Role == block.RolePromptFragments {
			parsed.Elements[index].Content = list
			break
		}
	}
	written := write(t, LumiverseModule{}, parsed)
	var ordinary struct {
		Blocks []struct {
			Content string `json:"content"`
		} `json:"blocks"`
	}
	if err := json.Unmarshal(written.Body, &ordinary); err != nil {
		t.Fatalf("read the ordinary preset: %v", err)
	}
	if len(ordinary.Blocks) != 2 || ordinary.Blocks[1].Content != privateText {
		t.Errorf("written blocks = %+v, want the exact restored private text", ordinary.Blocks)
	}
	for _, privateMarker := range []string{"presetBlock", `"sealed"`, "sealedKey", "sealed_key"} {
		if strings.Contains(string(written.Body), privateMarker) {
			t.Errorf("the ordinary artifact retained %q", privateMarker)
		}
	}
}

func TestReadingAKeyedPlaceholderMarksItForReuse(t *testing.T) {
	t.Parallel()
	parsed := parse(t, `{
		"schemaVersion": 1,
		"name": "Re-uploaded preset",
		"blocks": [{
			"id": "private",
			"content": "{{presetBlock::dialogue.frame}}",
			"enabled": true,
			"sealed": true,
			"sealed_key": "dialogue.frame"
		}]
	}`)

	fragment := promptList(t, parsed.Elements).Fragments[0]
	if !fragment.Private || fragment.Text != "" {
		t.Errorf("placeholder stub = %+v", fragment)
	}
	if len(parsed.PrivatePrompts) != 1 {
		t.Fatalf("private prompts = %d, want 1", len(parsed.PrivatePrompts))
	}
	private := parsed.PrivatePrompts[0]
	if private.FragmentID != fragment.ID || private.SourceKey != "dialogue.frame" ||
		private.Text != "" || !private.ReuseExisting {
		t.Errorf("private prompt = %+v", private)
	}
}

func TestMalformedKeyedPrivatePromptMetadataIsRefused(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name   string
		blocks string
	}{
		{
			name: "duplicate key",
			blocks: `[
				{"id":"one","content":"First","enabled":true,"sealed":true,"sealedKey":"same"},
				{"id":"two","content":"Second","enabled":true,"sealed":true,"sealedKey":"same"}
			]`,
		},
		{
			name:   "missing key",
			blocks: `[{"id":"one","content":"Private","enabled":true,"sealed":true}]`,
		},
		{
			name:   "key without the private flag",
			blocks: `[{"id":"one","content":"Private","enabled":true,"sealedKey":"orphan"}]`,
		},
		{
			name: "mismatched placeholder",
			blocks: `[{"id":"one","content":"{{presetBlock::other}}","enabled":true,` +
				`"sealed":true,"sealedKey":"expected"}]`,
		},
		{
			name: "prompt marker",
			blocks: `[{"id":"one","marker":"chat_history","content":"Private",` +
				`"enabled":true,"sealed":true,"sealedKey":"marker"}]`,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			file := document(t, `{"schemaVersion":1,"blocks":`+test.blocks+`}`)
			match, matched := (LumiverseModule{}).Match(file)
			if !matched {
				t.Fatal("the Lumiverse marker was not matched")
			}
			_, err := (LumiverseModule{}).Parse(context.Background(), file, match)
			if reason, classified := format.FailureOf(err); !classified ||
				reason != format.FailureMalformedInput {
				t.Fatalf("parse error = %v, want a malformed input refusal", err)
			}
			if !strings.Contains(err.Error(), "private prompt") {
				t.Errorf("parse error = %v, want useful private prompt detail", err)
			}
		})
	}
}

func TestASillyTavernOriginOffersNoAppForPrivatePrompts(t *testing.T) {
	t.Parallel()
	parsed := parse(t, sillyTavernPreset)
	offered := testRegistry(t).OfferedFormats(format.CapabilitySubject{
		Type: Type, OriginalFormat: SillyTavernID, Elements: parsed.Elements,
	})
	if apps := private.EligibleApps(testRegistry(t), format.OfferedIDs(offered)); len(apps) != 0 {
		t.Fatalf("apps allowed private prompts from a SillyTavern original format = %v, want none", apps)
	}
}

func TestALargePayloadImportsWithinTheDeclaredLimits(t *testing.T) {
	t.Parallel()
	const wanted = 1_060_000
	blocks := make([]string, 0, 512)
	filler := strings.Repeat("a scene that keeps going. ", 80)
	for size := 0; size < wanted+50_000; size += len(filler) + 120 {
		blocks = append(blocks, fmt.Sprintf(
			`{"id":"frag-%d","name":"Fragment %d","role":"system","content":%q,`+
				`"enabled":true,"position":"pre_history"}`,
			len(blocks), len(blocks), filler,
		))
	}
	body := `{"schemaVersion":1,"name":"Big","blocks":[` + strings.Join(blocks, ",") + `]}`
	if len(body) < wanted {
		t.Fatalf("the fixture is %d bytes, want at least %d", len(body), wanted)
	}

	declaration := (LumiverseModule{}).Declaration()
	if int64(len(body)) > int64(declaration.Limits.PayloadBytes) {
		t.Fatalf("%d bytes is over the declared payload limit of %d",
			len(body), declaration.Limits.PayloadBytes)
	}
	parsed := parse(t, body)
	if got := len(promptList(t, parsed.Elements).Fragments); got != len(blocks) {
		t.Fatalf("read %d fragments out of %d", got, len(blocks))
	}
	if err := block.ValidateContentLimits(parsed.Elements); err != nil {
		t.Fatalf("content limits: %v", err)
	}
}

func TestABlockListThatIsNotAListRefusesTheImport(t *testing.T) {
	t.Parallel()
	file := document(t, `{"schemaVersion": 1, "blocks": {"0": {}}}`)
	match, matched := (LumiverseModule{}).Match(file)
	if !matched {
		t.Fatal("the marker was not recognised")
	}
	_, err := (LumiverseModule{}).Parse(context.Background(), file, match)
	if reason, classified := format.FailureOf(err); !classified ||
		reason != format.FailureMalformedInput {
		t.Fatalf("parse error = %v, want a malformed input refusal", err)
	}
}

func TestADescriptionTooLongToBindStaysInTheFile(t *testing.T) {
	t.Parallel()
	long := strings.Repeat("a long README of a description. ", 40)
	if len([]rune(long)) <= format.MaxBlurbRunes {
		t.Fatalf("the fixture is %d runes, want more than %d",
			len([]rune(long)), format.MaxBlurbRunes)
	}
	parsed := parse(t, strings.Replace(
		lumiversePreset, "A calm narrator with a short leash.", long, 1,
	))
	if parsed.Header.Blurb != "" {
		t.Errorf("blurb = %q, want none rather than a shortened one", parsed.Header.Blurb)
	}
	body := preservedPayload(t, parsed.Remainder, format.OwnerWork, lumiverseNamespace)
	if string(body["description"]) != string(mustEncode(t, long)) {
		t.Error("the description was not kept whole in the file")
	}

	var written map[string]json.RawMessage
	if err := json.Unmarshal(write(t, LumiverseModule{}, parsed).Body, &written); err != nil {
		t.Fatalf("read the written preset: %v", err)
	}
	if string(written["description"]) != string(mustEncode(t, long)) {
		t.Errorf("description = %s, want the creator's own text back whole",
			written["description"])
	}
}

func mustEncode(t *testing.T, value any) json.RawMessage {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("encode: %v", err)
	}
	return encoded
}

func TestTheBlurbBindsBothWaysForALumiversePreset(t *testing.T) {
	t.Parallel()
	parsed := parse(t, lumiversePreset)
	if parsed.Header.Blurb != "A calm narrator with a short leash." {
		t.Fatalf("blurb = %q, want the file's description", parsed.Header.Blurb)
	}
	edited := parsed.Header
	edited.Blurb = "Rewritten by the creator."
	written := write(t, LumiverseModule{}, format.Parsed{
		Header: edited, Elements: parsed.Elements, Remainder: parsed.Remainder,
	})
	var body map[string]json.RawMessage
	if err := json.Unmarshal(written.Body, &body); err != nil {
		t.Fatalf("read the written preset: %v", err)
	}
	if string(body["description"]) != `"Rewritten by the creator."` {
		t.Errorf("description = %s, want the blurb the creator wrote", body["description"])
	}
	if !slices.Contains((LumiverseModule{}).Declaration().Header, format.HeaderBlurb) {
		t.Error("the writer does not declare the blurb it writes")
	}
	if slices.Contains((SillyTavernModule{}).Declaration().Header, format.HeaderBlurb) {
		t.Error("the SillyTavern preset declares a blurb it has nowhere to put")
	}
}

func TestAVariableComesBackOnTheFragmentItBelongsTo(t *testing.T) {
	t.Parallel()
	parsed := parse(t, lumiversePreset)
	written := write(t, LumiverseModule{}, parsed)
	again := parse(t, string(written.Body))

	list := promptList(t, again.Elements)
	schema := variableSchema(t, again.Elements)
	if len(schema.Variables) != 1 {
		t.Fatalf("read %d variables back, want 1", len(schema.Variables))
	}
	variable := schema.Variables[0]
	if variable.FragmentID == nil || *variable.FragmentID != list.Fragments[0].ID {
		t.Error("the variable came back on the wrong fragment")
	}
	if variable.Value == nil || *variable.Value.Text != "sharp" {
		t.Errorf("saved choice = %+v, want the one the creator saved", variable.Value)
	}
	if len(variable.Options) != 2 || variable.Options[1].Key != "sharp" ||
		variable.Options[1].Value != "clipped and cold" {
		t.Errorf("choices = %+v, want the key and the text apart", variable.Options)
	}
}

func TestLumiverseRangeVariableComesBackWhole(t *testing.T) {
	t.Parallel()
	const variable = `{"id":"pace","name":"pace","label":"Pace","type":"range",` +
		`"min":0,"max":20,"step":1,"defaultValue":[0,5]}`
	parsed := parse(t, `{"schemaVersion":1,"name":"Quiet Room","blocks":[`+
		`{"id":"one","name":"Pace","content":"","variables":[`+variable+`]}]}`)

	var written struct {
		Blocks []struct {
			Variables []map[string]any `json:"variables"`
		} `json:"blocks"`
	}
	if err := json.Unmarshal(write(t, LumiverseModule{}, parsed).Body, &written); err != nil {
		t.Fatalf("read the written preset: %v", err)
	}
	var want map[string]any
	if err := json.Unmarshal([]byte(variable), &want); err != nil {
		t.Fatalf("read the variable: %v", err)
	}
	if got := written.Blocks[0].Variables[0]; !reflect.DeepEqual(got, want) {
		t.Errorf("variable = %v, want %v", got, want)
	}
}
