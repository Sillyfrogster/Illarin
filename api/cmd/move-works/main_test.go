package main

import (
	"fmt"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	shownText  = "Bring a lantern to the west shelf."
	hiddenText = "hidden-canary-3b77c1"
)

func TestOldSectionsReachThePage(t *testing.T) {
	t.Parallel()
	for kind, part := range map[string]string{
		"character": `{"definition":"character_core","hidden":false,"elements":[{"id":"%s","type":"prose","role":"description","version":1,"options":{},"content":{"text":"She keeps the books."}}]}`,
		"lorebook":  `{"definition":"lorebook_core","hidden":false,"elements":[{"id":"%s","type":"entry_table","role":"lorebook_entries","version":1,"options":{},"content":{"entries":[]}}]}`,
	} {
		t.Run(kind, func(t *testing.T) {
			t.Parallel()
			works, pool := apitest.Works(t)
			owner := apitest.Owner(t, works, "mossy.lantern")
			workID := oldWork(t, pool, owner, kind, fmt.Sprintf(part, uuid.New()))

			moved, err := move(t.Context(), pool, works, works.Registry())
			if err != nil || moved.works != 1 || moved.versions != 2 || moved.sections != 4 {
				t.Fatalf("moved %+v, %v; want one work with two versions of two sections", moved, err)
			}
			if again, err := move(t.Context(), pool, works, works.Registry()); err != nil || again != (counts{}) {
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
		parts, sections, _, err := split("character", old)
		if err != nil || len(sections) != 0 || len(parts) != 1 {
			t.Fatalf("%s: got %d parts, %d sections and %v; want one gallery", name, len(parts), len(sections), err)
		}
		held := parts[0].Elements[0].Content.(block.ImageSet).Images
		if len(held) != len(old) || !held[len(held)-1].OmitFromDownloads {
			t.Errorf("%s: the gallery holds %+v; want every picture, and the loose one out of downloads", name, held)
		}
	}
}

func TestHiddenNotesStopTheMove(t *testing.T) {
	t.Parallel()
	_, _, _, err := split("character", []oldBlock{{Definition: "author_notes", Hidden: true, Elements: []block.Element{{
		ID: uuid.New(), Type: block.TypeProse, Role: block.RoleCreatorNotes, Content: block.Prose{Text: hiddenText},
	}}}})
	if err == nil || strings.Contains(err.Error(), hiddenText) {
		t.Errorf("moving hidden notes said %v; want a stop that does not repeat them", err)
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
		    values ($1, 1, 'Ilse', false, jsonb_build_object('blocks', $2::jsonb)) returning id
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
