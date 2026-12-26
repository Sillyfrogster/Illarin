package main

import (
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/google/uuid"
)

func oldPost(blocks string) string {
	return `{"version": 2, "content": [` + blocks + `]}`
}

func oldLine(spans string) string { return `{"type":"paragraph","content":[` + spans + `]}` }

func TestOldPostsBecomeMarkdown(t *testing.T) {
	t.Parallel()
	lamp := `"mediaId":"0b8c1f7e-52a5-4c1b-8f5e-6d0f3b0f1a11","alt":"A lamp"`
	for name, one := range map[string]struct{ old, want string }{
		"marks around spaces": {
			oldLine(`{"type":"text","text":"Read "},{"type":"text","text":"this ","marks":[{"type":"bold"}]},{"type":"text","text":"now"}`),
			"Read **this** now",
		},
		"marks against letters": {
			oldLine(`{"type":"text","text":"Note:","marks":[{"type":"bold"}]},{"type":"text","text":"read"}`),
			"**Note:**&#114;ead",
		},
		"words that look like Markdown": {
			oldLine(`{"type":"text","text":"1. a <b> *b* snake_case [c]"}`),
			`1\. a &lt;b> \*b\* snake_case \[c\]`,
		},
		"a link with code": {
			oldLine(`{"type":"text","text":"npm i","marks":[{"type":"code"},{"type":"link","href":"https://a.example/x_(y)"}]}`),
			"[`npm i`](https://a.example/x_\\(y\\))",
		},
		"two lists": {
			`{"type":"bulletList","content":[{"type":"listItem","content":[` + oldLine(`{"type":"text","text":"a"}`) + `]}]},` +
				`{"type":"taskList","content":[{"type":"taskItem","done":true,"content":[` + oldLine(`{"type":"text","text":"b"}`) + `]}]}`,
			"- a\n\n* [x] b",
		},
		"a callout": {
			`{"type":"callout","kind":"tip","content":[` + oldLine(`{"type":"text","text":"a"}`) + `,` + oldLine(`{"type":"text","text":"b"}`) + `]}`,
			"!!! tip\n    a\n    \n    b",
		},
		"code holding a fence": {
			`{"type":"codeBlock","language":"plain","source":"` + "```\\nx\\n```" + `"}`,
			"````\n```\nx\n```\n````",
		},
		"a table with no heading row": {
			`{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableCell","content":[` + oldLine(`{"type":"text","text":"a|b"}`) + `]}]}]}`,
			"|  |\n| --- |\n| a\\|b |",
		},
		"pictures": {
			`{"type":"heading","level":2,"anchor":"x","content":[{"type":"text","text":"C #"}]},{"type":"gallery","content":[{"type":"galleryImage",` +
				lamp + `,"caption":"By \"Ann\""},{"type":"galleryImage",` + lamp + `}]}`,
			"## C \\#\n\n" + `![A lamp](media:0b8c1f7e-52a5-4c1b-8f5e-6d0f3b0f1a11 "By \"Ann\"") ![A lamp](media:0b8c1f7e-52a5-4c1b-8f5e-6d0f3b0f1a11)`,
		},
	} {
		if got, _, err := postMarkdown(oldPost(one.old)); err != nil || got != one.want {
			t.Errorf("%s became %q, %v; want %q", name, got, err, one.want)
		}
	}
}

func TestUnknownPostPartStops(t *testing.T) {
	t.Parallel()
	for _, block := range []string{
		`{"type":"poll","content":[]}`,
		`{"type":"divider","canary":"4e02"}`,
		oldLine(`{"type":"text","text":"canary","marks":[{"type":"glow"}]}`),
	} {
		_, old, err := postMarkdown(oldPost(block))
		if !old || err == nil || strings.Contains(err.Error(), "canary") {
			t.Errorf("%s gave %v; want an error that repeats none of it", block, err)
		}
	}
}

func TestPostsMovedOnce(t *testing.T) {
	t.Parallel()
	works, pool := apitest.Works(t)
	author := apitest.Owner(t, works, "mossy.lantern")
	markdown := `{"version": "of a post that shows some JSON"}`
	id := uuid.New()
	if _, err := pool.Exec(t.Context(), `
		with one as (
			insert into posts (id, author_id, category_id, title, body)
			select $1, $2, id, 'Lanterns', $3 from blog_categories limit 1 returning id, category_id
		), other as (
			insert into posts (id, author_id, category_id, title, body)
			select gen_random_uuid(), $2, category_id, 'JSON', $4 from one
		)
		insert into post_revisions (id, post_id, number, title, summary, slug, category_id, body, captured_for)
		select gen_random_uuid(), id, 1, 'Lanterns', '', 'lanterns', category_id, $3, 'checkpoint' from one
	`, id, author, oldPost(oldLine(`{"type":"text","text":"Lit."}`)), markdown); err != nil {
		t.Fatalf("write old posts: %v", err)
	}
	for _, want := range []int{2, 0} {
		if moved, err := movePosts(t.Context(), pool); err != nil || moved != want {
			t.Errorf("moved %d, %v; want %d", moved, err, want)
		}
	}
	var post, kept, other string
	if err := pool.QueryRow(t.Context(), `
		select body, (select body from post_revisions where post_id = posts.id), (select body from posts where title = 'JSON')
		  from posts where id = $1`, id).Scan(&post, &kept, &other); err != nil {
		t.Fatalf("read the posts: %v", err)
	}
	if post != "Lit." || kept != "Lit." || other != markdown {
		t.Errorf("the posts read %q, %q and %q", post, kept, other)
	}
}
