package upload_test

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/download"
	"github.com/Sillyfrogster/Illarin/api/internal/format/modules"
	"github.com/Sillyfrogster/Illarin/api/internal/outside"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const libraryCard = `{"spec":"chara_card_v2","spec_version":"2.0","data":{
	"name":"Wren","description":"Keeps the library.","first_mes":"Mind the step.",
	"mes_example":"<START>\n{{char}}: Who goes there?\n\n{{user}}: Only me.",
	"extensions":{"regex_scripts":[{"scriptName":"Hush","findRegex":"/shout/gi","replaceString":"whisper"}]},
	"character_book":{"name":"Shelves","entries":[
		{"keys":["lamp"],"content":"The lamp never goes out.","comment":"Lamp","enabled":true,"insertion_order":3,
		 "extensions":{"prevent_recursion":true}},
		{"keys":["wick"],"content":"Trim it at dusk.","comment":"lamp","enabled":true,"insertion_order":4,"extensions":{"depth":2}}
	]}}}`

// as the first reader stored libraryCard
var libraryCardBefore = []string{
	`update work_parts set content = content #- '{entries,0,recursion,prevent}' #- '{entries,0,name}' #- '{entries,1,name}'
	  where role = 'lorebook_entries'`,
	`update work_kept_data set payload = (case when payload::text like '%depth%'
	        then '{"comment":"lamp","extensions":{"depth":2}}'
	        else '{"comment":"Lamp","extensions":{"prevent_recursion":true}}' end)::json
	  where namespace = 'character_book' and owner_type = 'item'`,
	`update work_parts set content = jsonb_set(content, '{turns}', (content -> 'turns') - 0) where role = 'example_dialogue'`,
	`delete from work_kept_data where namespace in ('mes_example', 'regex_scripts')`,
	`delete from work_parts where role = 'regex_scripts'`,
	`insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
	 select id, 'asset', work_id, 'regex_scripts',
	        '[{"scriptName":"Hush","findRegex":"/shout/gi","replaceString":"whisper"}]' from work_versions`,
}

func setStored(t *testing.T, works *work.Service, statements ...string) {
	t.Helper()
	err := pgx.BeginFunc(t.Context(), works.Pool(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(t.Context(), `set local illarin.updating_page = 'on'`); err != nil {
			return err
		}
		for _, statement := range statements {
			if _, err := tx.Exec(t.Context(), statement); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("set what is stored: %v", err)
	}
}

func publishedFile(t *testing.T, filename, file string) (*work.Service, uuid.UUID) {
	t.Helper()
	registry, err := modules.Registry()
	if err != nil {
		t.Fatal(err)
	}
	works, _ := apitest.WorksWithRegistry(t, registry)
	owner := apitest.Owner(t, works, "quiet.shelf")
	made := apitest.UploadOne(t, works, owner, filename, []byte(file))
	apitest.PublishImported(t, works, owner, made)
	return works, made.ID
}

func repaired(t *testing.T, works *work.Service, pictures upload.PictureReader) upload.Repaired {
	t.Helper()
	done, err := upload.NewService(works.Pool(), works, pictures).Repair(t.Context(), pictures == nil)
	if err != nil {
		t.Fatalf("Repair: %v", err)
	}
	return done
}

func downloaded(t *testing.T, works *work.Service, id uuid.UUID, format string) string {
	t.Helper()
	file, err := download.NewService(works.Pool(), works).OpenExport(t.Context(), id, nil, format, nil, nil)
	if err != nil {
		t.Fatalf("download: %v", err)
	}
	return string(file.Body)
}

func storedVersions(t *testing.T, works *work.Service) string {
	t.Helper()
	var stored string
	if err := works.Pool().QueryRow(t.Context(), `
		select (select jsonb_agg(to_jsonb(part) order by version_id, role) from work_parts part)::text
		    || (select jsonb_agg(to_jsonb(kept) order by version_id, owner_id, namespace) from work_kept_data kept)::text
		    || (select count(*) from work_versions) || ' ' || (select count(*) from notification_events)
	`).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	return stored
}

func TestRepairRestoresLostParts(t *testing.T) {
	t.Parallel()
	works, id := publishedFile(t, "wren.json", libraryCard)
	whole := downloaded(t, works, id, "chara_card_v2")
	setStored(t, works, libraryCardBefore...)

	if done := repaired(t, works, nil); done.Restored != 3 || done.LeftAlone != 0 {
		t.Fatalf("repaired %+v, want three parts", done)
	}
	var card, want struct {
		Data struct {
			Sample     string `json:"mes_example"`
			Extensions struct {
				Scripts []struct{ FindRegex string } `json:"regex_scripts"`
			}
			Book json.RawMessage `json:"character_book"`
		}
	}
	for file, into := range map[string]any{downloaded(t, works, id, "chara_card_v2"): &card, whole: &want} {
		if err := json.Unmarshal([]byte(file), into); err != nil {
			t.Fatal(err)
		}
	}
	if card.Data.Sample != want.Data.Sample || string(card.Data.Book) != string(want.Data.Book) {
		t.Errorf("download = %+v, want %+v", card, want)
	}
	if scripts := card.Data.Extensions.Scripts; len(scripts) != 1 || scripts[0].FindRegex != "/shout/gi" {
		t.Errorf("scripts = %+v, want the one in the file", scripts)
	}

	before := storedVersions(t, works)
	if done := repaired(t, works, nil); done.Restored != 0 || storedVersions(t, works) != before {
		t.Errorf("a second repair did %+v", done)
	}
	if !strings.HasSuffix(before, "]1 1") {
		t.Errorf("versions and notices = %q, want only the published one's", before[len(before)-5:])
	}
}

func entryIDs(t *testing.T, works *work.Service) string {
	t.Helper()
	var ids string
	if err := works.Pool().QueryRow(t.Context(), `
		select string_agg(entry ->> 'id', ' ' order by entry ->> 'text')
		  from work_parts, jsonb_array_elements(content -> 'entries') entry where role = 'lorebook_entries'
	`).Scan(&ids); err != nil {
		t.Fatal(err)
	}
	return ids
}

func TestRepairKeepsEntryIDs(t *testing.T) {
	t.Parallel()
	works, _ := publishedFile(t, "wren.json", libraryCard)
	setStored(t, works, libraryCardBefore...)
	before := entryIDs(t, works)

	repaired(t, works, nil)
	if after := entryIDs(t, works); after != before {
		t.Errorf("entry ids = %s, want %s", after, before)
	}
}

func TestRepairRereadsLumiverseLorebook(t *testing.T) {
	t.Parallel()
	works, id := publishedFile(t, "shelves.json", `{"type":"lumiverse_world_book","version":1,"name":"Shelves","entries":[
		{"key":["lamp"],"content":"The lamp never goes out.","comment":"Lamp","folder":"Rooms"}]}`)
	setStored(t, works,
		`update work_versions set original_format = 'lorebook'`,
		`update work_original_files set format = 'lorebook'`,
		`update work_kept_data set namespace = 'lorebook_entry', payload = '{"key":["lamp"],"comment":"Lamp","folder":"Rooms"}'
		  where namespace = 'lorebook_lumiverse_entry'`,
		`update work_parts set content = jsonb_set(jsonb_set(content #- '{entries,0,name}', '{entries,0,keys}', 'null'),
		        '{entries,0,order}', '0') where role = 'lorebook_entries'`)

	if done := repaired(t, works, nil); done.Restored != 1 {
		t.Fatalf("repaired %+v, want the entries", done)
	}
	file := downloaded(t, works, id, "lorebook_lumiverse")
	for _, held := range []string{`"key":["lamp"]`, `"folder":"Rooms"`} {
		if !strings.Contains(file, held) {
			t.Errorf("download = %s, want %s", file, held)
		}
	}
}

func TestRepairLeavesEditedParts(t *testing.T) {
	t.Parallel()
	works, _ := publishedFile(t, "wren.json", libraryCard)
	setStored(t, works, libraryCardBefore...)
	setStored(t, works,
		`update work_parts set content = jsonb_set(content, '{entries,0,text}', '"The lamp is out."') where role = 'lorebook_entries'`,
		`update work_parts set content = jsonb_set(content, '{turns,0,text}', '"Who is it?"') where role = 'example_dialogue'`,
		`delete from work_kept_data where namespace = 'regex_scripts'`)
	before := storedVersions(t, works)

	if done := repaired(t, works, nil); done.Restored != 0 || done.LeftAlone != 3 {
		t.Errorf("repaired %+v, want three parts left", done)
	}
	if storedVersions(t, works) != before {
		t.Error("an edited part changed")
	}
}

func TestRepairKeepsPromptsPrivate(t *testing.T) {
	t.Parallel()
	works, _ := publishedFile(t, "preset.json", `{"temperature":1,"prompts":[
		{"identifier":"main","name":"Main","role":"system","content":"Speak softly."},
		{"identifier":"spare","name":"Spare","role":"system","content":"Speak up."}
	],"prompt_order":[{"character_id":100001,"order":[{"identifier":"main","enabled":true}]}]}`)
	setStored(t, works,
		`delete from work_kept_data where namespace = 'preset_sillytavern_unlisted'`,
		`insert into work_private_prompts (version_id, prompt_id, text)
		 select version_id, (content #>> '{fragments,0,id}')::uuid, content #>> '{fragments,0,text}'
		   from work_parts where role = 'prompt_fragments'`,
		`update work_parts set content = jsonb_set(jsonb_set(content, '{fragments,0,text}', '""'), '{fragments,0,private}', 'true')
		  where role = 'prompt_fragments'`)

	if done := repaired(t, works, nil); done.Restored != 1 {
		t.Fatalf("repaired %+v, want the prompts", done)
	}
	stored := storedVersions(t, works)
	if !strings.Contains(stored, "preset_sillytavern_unlisted") {
		t.Error("the unused prompt is still in the order")
	}
	if strings.Contains(stored, "Speak softly.") {
		t.Error("a private prompt's text became public")
	}
}

func TestRepairCopiesPackPictures(t *testing.T) {
	t.Parallel()
	const address = "https://images.example/selene.png"
	works, id := publishedFile(t, "night-shift.json", `{"packName":"Night shift","loomItems":[],
		"lumiaItems":[{"lumiaName":"Selene","avatarUrl":"`+address+`"}]}`)

	done := repaired(t, works, func(context.Context, string, int64) ([]byte, string, error) {
		return apitest.PNG(t, 96, 96), "image/png", nil
	})
	if done.Pictures != 1 || done.Restored != 1 {
		t.Fatalf("repaired %+v, want one picture", done)
	}
	if file := downloaded(t, works, id, "pack_lumiverse"); strings.Contains(file, address) || !strings.Contains(file, "/media/") {
		t.Errorf("download = %s, want the copy", file)
	}
}

func TestFillBlanksKeepsCreatorWords(t *testing.T) {
	t.Parallel()
	works, id := publishedFile(t, "wren.json", libraryCard)
	setStored(t, works, libraryCardBefore...)
	setStored(t, works,
		`update work_versions set original_format = 'v1', original_file_id = null`,
		`update work_parts set content = jsonb_set(content, '{entries,0,name}', '"Lantern"') where role = 'lorebook_entries'`,
		`update work_kept_data set payload = '{"comment":"lamp","extensions":{"depth":2,"position":1,"display_index":7}}'
		  where payload::text like '%depth%'`)

	filled, err := apitest.Uploads(works).FillBlanks(t.Context(), true)
	if err != nil {
		t.Fatal(err)
	}
	if filled != (upload.Filled{Versions: 1, Entries: 2, Scripts: 1}) {
		t.Errorf("filled %+v, want two entries and one script", filled)
	}
	file := downloaded(t, works, id, "chara_card_v2")
	for _, held := range []string{`"Lantern"`, `"comment":"lamp"`, `"position":"after_char"`, `"prevent_recursion":true`, `"findRegex":"/shout/gi"`} {
		if !strings.Contains(file, held) {
			t.Errorf("download = %s, want %s", file, held)
		}
	}
	if strings.Contains(file, `"Lamp"`) {
		t.Error("a name its creator wrote was replaced")
	}
}

func TestFillBlanksCopiesPictures(t *testing.T) {
	t.Parallel()
	works, id := publishedFile(t, "night-shift.json", `{"packName":"Night shift","loomItems":[],"lumiaItems":[
		{"lumiaName":"Selene","avatarUrl":"https://images.example/selene.png"},
		{"lumiaName":"Ash","avatarUrl":"https://images.example/gone.png"}]}`)
	setStored(t, works, `update work_versions set original_format = 'v1', original_file_id = null`)

	uploads := upload.NewService(works.Pool(), works, func(_ context.Context, address string, _ int64) ([]byte, string, error) {
		if strings.Contains(address, "gone") {
			return nil, "", outside.ErrAddress
		}
		return apitest.PNG(t, 96, 96), "image/png", nil
	})
	if filled, err := uploads.FillBlanks(t.Context(), false); err != nil || filled.Pictures != 1 || filled.Skipped != 1 {
		t.Fatalf("filled %+v, %v; want one picture and one link", filled, err)
	}
	file := downloaded(t, works, id, "pack_lumiverse")
	if strings.Contains(file, "selene.png") || !strings.Contains(file, "gone.png") {
		t.Errorf("download = %s, want the copy and the other link", file)
	}
}

func TestFillBlanksFillsPresetScripts(t *testing.T) {
	t.Parallel()
	works, id := publishedFile(t, "dusk.json", `{"schemaVersion":1,"name":"Dusk","blocks":[{"id":"a","name":"Main","content":"Stay in the scene.","role":"system","enabled":true}],
		"regex_scripts":[{"name":"Hush","find_regex":"shout","replace_string":"whisper","placement":["ai_output"],"target":["response"]}]}`)
	setStored(t, works,
		`update work_versions set original_format = 'v1', original_file_id = null`,
		`update work_parts set content = content #- '{scripts,0,affects}' where role = 'regex_scripts'`,
		`delete from work_kept_data where namespace = 'preset_lumiverse_script'`,
		`insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
		 select version_id, 'item', (content #>> '{scripts,0,id}')::uuid, 'preset_lumiverse_script', '{"target":["response"]}'
		   from work_parts where role = 'regex_scripts'`)

	filled, err := apitest.Uploads(works).FillBlanks(t.Context(), true)
	if err != nil || filled != (upload.Filled{Versions: 1, Scripts: 1}) {
		t.Fatalf("filled %+v, %v; want one script", filled, err)
	}
	if file := downloaded(t, works, id, "preset_lumiverse"); !strings.Contains(file, `"response"`) {
		t.Errorf("download = %s, want what the script changes", file)
	}
}

const rangedPreset = `{"schemaVersion":1,"name":"Dusk","blocks":[{"id":"a","name":"Main","content":"Stay.","role":"system","enabled":true,
	"variables":[{"id":"pace","name":"pace","label":"Pace","type":"range","min":0,"max":20,"step":1,"defaultValue":[0,5]}]}]}`

// turns rangedPreset into text beside its own fields
var rangedPresetBefore = []string{
	`update work_parts set content = jsonb_set(content, '{variables,0,widget}', '"text"')
	        #- '{variables,0,default}' #- '{variables,0,value}' where role = 'prompt_variables'`,
	`update work_kept_data set payload = (payload::jsonb || '{"type":"range","defaultValue":[0,5]}')::json
	  where namespace = 'preset_lumiverse_variable'`,
}

func TestFillRangesReadsKeptOnes(t *testing.T) {
	t.Parallel()
	works, id := publishedFile(t, "dusk.json", rangedPreset)
	setStored(t, works, rangedPresetBefore...)
	if filled, err := apitest.Uploads(works).FillRanges(t.Context()); err != nil || filled != 1 {
		t.Fatalf("filled %d, %v; want one range", filled, err)
	}
	var left int
	if err := works.Pool().QueryRow(t.Context(), `select count(*) from work_parts where role = 'prompt_variables'
		and (content #>> '{variables,0,widget}' <> 'range' or content #>> '{variables,0,default,numbers,1}' <> '5')`).Scan(&left); err != nil || left != 0 {
		t.Errorf("%d versions still hold the range as text: %v", left, err)
	}
	if file := downloaded(t, works, id, "preset_lumiverse"); !strings.Contains(file, `"defaultValue":[0,5]`) {
		t.Errorf("download = %s, want where the range starts", file)
	}
}
