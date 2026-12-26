package main

import (
	"bytes"
	"context"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/outside"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	shownText  = "Bring a lantern to the west shelf."
	hiddenText = "hidden-canary-3b77c1"

	description = `{"definition":"character_core","hidden":false,"elements":[{"id":"0b8c1f7e-52a5-4c1b-8f5e-6d0f3b0f1a11","type":"prose","role":"description","version":1,"options":{},"content":{"text":"She keeps the books."}}]}`
)

func TestOldSectionsReachThePage(t *testing.T) {
	t.Parallel()
	for kind, part := range map[string]string{
		"character": description,
		"lorebook":  `{"definition":"lorebook_core","hidden":false,"elements":[{"id":"7c1e0d52-3f8e-4c39-a1c4-9f6b2f5f3c22","type":"entry_table","role":"lorebook_entries","version":1,"options":{},"content":{"entries":[]}}]}`,
	} {
		t.Run(kind, func(t *testing.T) {
			t.Parallel()
			works, pool := apitest.Works(t)
			owner := apitest.Owner(t, works, "mossy.lantern")
			workID := oldWork(t, pool, owner, kind, part)

			moved, err := move(t.Context(), pool, works)
			if err != nil || moved.works != 1 || moved.versions != 2 || moved.sections != 4 {
				t.Fatalf("moved %+v, %v; want one work with two versions of two sections", moved, err)
			}
			if again, err := move(t.Context(), pool, works); err != nil || again != (counts{}) {
				t.Fatalf("a second move did %+v, %v; want nothing", again, err)
			}

			reader := lookOf(t, works, workID, nil)
			if !strings.Contains(reader, shownText) || !strings.Contains(reader, "How to use this") {
				t.Errorf("a reader's page is missing the old section: %s", reader)
			}
			if strings.Contains(reader, hiddenText) {
				t.Error("a reader got a section its creator had hidden")
			}
			if own := lookOf(t, works, workID, &owner); !strings.Contains(own, hiddenText) {
				t.Error("the owner lost the section they had hidden")
			}
		})
	}
}

func TestLoosePicturesStayInGallery(t *testing.T) {
	t.Parallel()
	loose := func() oldBlock {
		return oldBlock{Definition: "custom_block", Elements: []block.Element{{
			ID: uuid.New(), Type: block.TypeImageSet,
			Content: block.ImageSet{Images: []block.ImageItem{{ID: uuid.New(), MediaID: uuid.New(), Name: "The harbor"}}},
		}}}
	}
	gallery := loose()
	gallery.Definition, gallery.Elements[0].Role = block.Gallery, block.RoleGallery
	for name, old := range map[string][]oldBlock{"no gallery": {loose()}, "a gallery": {gallery, loose()}} {
		made, err := split("character", old)
		if err != nil || len(made.sections) != 0 || len(made.parts) != 1 {
			t.Fatalf("%s: got %d parts, %d sections and %v; want one gallery", name, len(made.parts), len(made.sections), err)
		}
		held := made.parts[0].Elements[0].Content.(block.ImageSet).Images
		if len(held) != len(old) || !held[len(held)-1].OmitFromDownloads {
			t.Errorf("%s: the gallery holds %+v; want every picture, and the loose one out of downloads", name, held)
		}
	}
}

func TestHiddenNotesStayHidden(t *testing.T) {
	t.Parallel()
	for _, kind := range []string{"character", "theme"} {
		made, err := split(kind, []oldBlock{{Definition: "author_notes", Hidden: true, Elements: []block.Element{{
			ID: uuid.New(), Type: block.TypeProse, Role: block.RoleCreatorNotes, Content: block.Prose{Text: hiddenText},
		}}}})
		if err != nil || len(made.hidden) != 1 || len(made.parts)+len(made.sections) != 1 {
			t.Errorf("%s: hidden notes became %+v, %v; want them kept once and hidden", kind, made, err)
		}
	}
}

func TestShelfBecomesHiddenSections(t *testing.T) {
	t.Parallel()
	works, pool := apitest.Works(t)
	owner := apitest.Owner(t, works, "mossy.lantern")
	workID := oldWork(t, pool, owner, "character", description)
	stored, err := works.Store().Put(t.Context(), bytes.NewReader(apitest.PNG(t, 4, 4)))
	if err != nil {
		t.Fatalf("store a picture: %v", err)
	}
	if _, err := pool.Exec(t.Context(), `
		with held as (
			insert into work_shelf_imports (id, work_id, source, title) values (gen_random_uuid(), $1, 'readme', 'Lanterns') returning id
		), picture as (
			insert into work_media (id, work_id, role, width, height, blob_id, is_current)
			values (gen_random_uuid(), $1, 'gallery', 4, 4, $2, false) returning id
		)
		insert into work_shelf_pieces (id, work_id, import_id, kind, section, text, name, address, media_id, position)
		select gen_random_uuid(), $1, held.id, 'section', 'Install', 'shelf-canary-51d0', '', '', null::uuid, 1 from held
		union all select gen_random_uuid(), $1, held.id, 'picture', 'Install', '', 'Outside', 'https://example.com/a.png', null, 2 from held
		union all select gen_random_uuid(), $1, held.id, 'picture', 'Install', '', 'Inside', '', picture.id, 3 from held, picture
	`, workID, stored.ID); err != nil {
		t.Fatalf("fill the shelf: %v", err)
	}
	if _, err := move(t.Context(), pool, works); err != nil {
		t.Fatalf("move: %v", err)
	}
	own := lookOf(t, works, workID, &owner)
	for _, part := range []string{"shelf-canary-51d0", "![Outside](https://example.com/a.png)", "![Inside](media:"} {
		if !strings.Contains(own, part) {
			t.Errorf("the owner's page is missing %q: %s", part, own)
		}
	}
	page, err := apitest.Pages(works).Detail(t.Context(), workID, nil, "")
	if err != nil {
		t.Fatalf("read the page: %v", err)
	}
	if strings.Contains(string(page.Look), "shelf-canary-51d0") {
		t.Error("a reader got a section from the shelf")
	}
	for _, picture := range page.Media {
		if picture.Role != "notes" {
			t.Errorf("a picture from the shelf joined the page as a %s", picture.Role)
		}
	}
}

func TestDifferenceStopsTheMove(t *testing.T) {
	t.Parallel()
	works, pool := apitest.Works(t)
	workID := oldWork(t, pool, apitest.Owner(t, works, "mossy.lantern"), "character", description)
	rows, err := pool.Query(t.Context(), oldVersions, workID)
	if err != nil {
		t.Fatalf("read the old version: %v", err)
	}
	from, err := pgx.CollectExactlyOneRow(rows, readOld)
	if err != nil {
		t.Fatalf("read the old version: %v", err)
	}
	to, err := split(from.workType, from.blocks)
	if err != nil {
		t.Fatalf("split the old version: %v", err)
	}
	if _, err := move(t.Context(), pool, works); err != nil {
		t.Fatalf("move: %v", err)
	}
	run := mover{works: works, downloads: apitest.Downloads(works)}
	for name, damage := range map[string]string{
		"nothing": `select $1::uuid`,
		"a part":  `update work_parts set content = '{"text":"She burns the books."}' where version_id = (select published_version_id from works where id = $1)`,
		"a name":  `update work_versions set name = 'Someone else' where id = (select published_version_id from works where id = $1)`,
		"kept data": `insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
			select published_version_id, 'element', id, 'invented', '{}' from works where id = $1`,
		"what is hidden": `update work_versions set look = look - 'hidden' where id = (select published_version_id from works where id = $1)`,
		"sections":       `update work_versions set look = '{}' where id = (select published_version_id from works where id = $1)`,
	} {
		tx, err := pool.Begin(t.Context())
		if err != nil {
			t.Fatalf("begin: %v", err)
		}
		defer tx.Rollback(context.Background())
		if _, err := tx.Exec(t.Context(), `set local illarin.updating_page = 'on'`); err != nil {
			t.Fatalf("open the version: %v", err)
		}
		if _, err := tx.Exec(t.Context(), damage, workID); err != nil {
			t.Fatalf("change %s: %v", name, err)
		}
		if err := run.compare(t.Context(), tx, workID, from, to); (err == nil) != (name == "nothing") {
			t.Errorf("with %s changed the comparison said %v", name, err)
		}
		if err := tx.Rollback(t.Context()); err != nil {
			t.Fatalf("roll back: %v", err)
		}
	}
}

func TestStampedWorksStillMove(t *testing.T) {
	t.Parallel()
	works, pool := apitest.Works(t)
	oldWork(t, pool, apitest.Owner(t, works, "mossy.lantern"), "character", description)
	if _, err := summary.RecomputeStaleFormats(t.Context(), pool, works.Registry()); err != nil {
		t.Fatalf("stamp as a starting site does: %v", err)
	}
	for _, want := range []int{1, 0} {
		if moved, err := move(t.Context(), pool, works); err != nil || moved.works != want {
			t.Errorf("moved %d works, %v; want %d", moved.works, err, want)
		}
	}
}

func TestPictureAddressesFound(t *testing.T) {
	t.Parallel()
	const at = "https://pictures.example/a.png"
	pictures := outsidePictures{site: apitest.Site}
	for text, want := range map[string][]string{
		"![a](" + at + ")":                              {at},
		"![a [b] c](" + at + ` "Title")`:                {at},
		"![](<https://pictures.example/a b.png>)":       {"https://pictures.example/a b.png"},
		"![](https://pictures.example/it's.png)":        {"https://pictures.example/it's.png"},
		"<img width=20 src=" + at + ">":                 {at},
		`<img alt="x" src="` + at + `" />`:              {at},
		"Three ``` marks, then ![a](" + at + ")":        {at},
		"Some ~~~ marks here, then ![a](" + at + ")":    {at},
		"```\n![a](" + at + ")\n```\n![b](" + at + "2)": {at + "2"},
		"```inline ![a](" + at + ")```":                 nil,
		"[a link](" + at + ")":                          nil,
		"![](" + apitest.Site + "/media/one)":           nil,
	} {
		var found []string
		same := pictures.replace(text, func(address string) string {
			found = append(found, address)
			return address
		})
		if !slices.Equal(found, want) || same != text {
			t.Errorf("%q gave %q and became %q; want %q", text, found, same, want)
		}
	}
}

func TestOutsidePicturesCopied(t *testing.T) {
	t.Parallel()
	works, pool := apitest.Works(t)
	owner := apitest.Owner(t, works, "mossy.lantern")
	workID := oldWork(t, pool, owner, "character", description+`,{"definition":"author_notes","hidden":false,"elements":[`+
		`{"id":"5b0f8f1c-1f0b-4a52-9d6e-0f6a3b8f7f10","type":"prose","role":"creator_notes","version":1,"options":{},"content":{"text":`+
		`"![Lamp](https://pictures.example/lamp_(1).png#left){200px} <img src='https://pictures.example/lamp_(1).png'> ![](https://gone.example/a.png) `+"`![](https://pictures.example/code.png)`"+`"}}]}`)
	if _, err := pool.Exec(t.Context(), `
		insert into public_profiles (user_id, biography) values ($1, 'I paint. ![Me](https://pictures.example/me.png)')
		on conflict (user_id) do update set biography = excluded.biography`, owner); err != nil {
		t.Fatalf("write a biography: %v", err)
	}
	if _, err := move(t.Context(), pool, works); err != nil {
		t.Fatalf("move: %v", err)
	}
	asked := []string{}
	pictures := outsidePictures{
		pool: pool, works: works, library: apitest.MediaLibrary(works.Store()), site: apitest.Site, limit: 1 << 20,
		read: func(_ context.Context, address string, _ int64) ([]byte, string, error) {
			asked = append(asked, address)
			if strings.Contains(address, "gone") {
				return nil, "", outside.ErrNotAPicture
			}
			return apitest.PNG(t, 4, 4), "image/png", nil
		},
	}
	if err := pictures.copyAll(t.Context()); err != nil {
		t.Fatalf("copy the pictures: %v", err)
	}
	if len(asked) != 3 {
		t.Errorf("asked for %v; want each picture once and nothing from code", asked)
	}
	var notes, biography string
	var kept int
	if err := pool.QueryRow(t.Context(), `
		select version.creator_notes, (select biography from public_profiles where user_id = $2),
		       (select count(*) from work_version_media held join work_media media on media.id = held.media_id
		         where held.version_id = version.id and media.role = 'notes')
		  from work_versions version where version.id = working_of($1)
	`, workID, owner).Scan(&notes, &biography, &kept); err != nil {
		t.Fatalf("read the notes: %v", err)
	}
	if kept != 1 || strings.Count(notes, "/media/") != 2 || !strings.Contains(notes, "#left){200px}") ||
		!strings.Contains(notes, "https://gone.example/a.png") || !strings.Contains(notes, "https://pictures.example/code.png") {
		t.Errorf("the notes keep %d pictures and read %q", kept, notes)
	}
	if !strings.Contains(biography, "/media/") || strings.Contains(biography, "pictures.example") {
		t.Errorf("the biography reads %q", biography)
	}
}

func oldWork(t *testing.T, pool *pgxpool.Pool, owner uuid.UUID, kind, part string) uuid.UUID {
	t.Helper()
	section := func(definition, text string, hidden bool) string {
		return fmt.Sprintf(`{"definition":"%s","hidden":%t,"elements":[{"id":"%s","type":"prose","version":1,"options":{},"content":{"text":"%s"}}]}`,
			definition, hidden, uuid.New(), text)
	}
	blocks := "[" + part + "," + section("usage", shownText, false) + "," + section("custom_block", hiddenText, true) + "]"
	workID := uuid.New()
	for _, statement := range []struct {
		sql  string
		args []any
	}{
		{`insert into works (id, type, owner_id, name, is_nsfw, lifecycle) values ($1, $2, $3, 'Ilse', false, 'draft')`,
			[]any{workID, kind, owner}},
		{`insert into work_blocks (id, work_id, definition, title, position, hidden, layout, width, elements)
		  select gen_random_uuid(), $1, block ->> 'definition', null, at, (block ->> 'hidden')::boolean, 'single', 'full', block -> 'elements'
		    from jsonb_array_elements($2::jsonb) with ordinality held (block, at)`,
			[]any{workID, blocks}},
		{`with version as (
		    insert into work_versions (work_id, number, name, is_nsfw, payload)
		    values ($1, 1, 'Ilse', false, jsonb_build_object('name', 'Ilse', 'blurb', '', 'tags', '[]'::jsonb, 'is_nsfw', false, 'blocks', $2::jsonb)) returning id
		  ) update works set lifecycle = 'published', published_version_id = version.id from version where works.id = $1`,
			[]any{workID, blocks}},
	} {
		if _, err := pool.Exec(t.Context(), statement.sql, statement.args...); err != nil {
			t.Fatalf("write an old work: %v", err)
		}
	}
	return workID
}

func lookOf(t *testing.T, works *work.Service, workID uuid.UUID, viewer *uuid.UUID) string {
	t.Helper()
	detail, err := apitest.Pages(works).Detail(t.Context(), workID, viewer, "")
	if err != nil {
		t.Fatalf("read the page: %v", err)
	}
	return string(detail.Look)
}
