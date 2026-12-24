package blog_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/blog"
)

type importedPost struct {
	Post     blogPost     `json:"post"`
	Warnings []importNote `json:"warnings"`
}

type importNote struct {
	Line    int    `json:"line"`
	Message string `json:"message"`
}

const theSameThing = "## Release notes\n\n" +
	"Illarin now reads **Markdown**. See the [notes](https://example.com/notes).\n"

func (s blogStack) imported(
	t *testing.T,
	who contributor,
	id, markdown string,
) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(map[string]any{
		"version": s.working(t, who.session, id).Version, "markdown": markdown,
	})
	if err != nil {
		t.Fatalf("encode import: %v", err)
	}
	return s.sent(t, who, jsonRequest(t,
		http.MethodPost, "/v1/blog/posts/"+id+"/import", string(body),
	))
}

func decodeImport(t *testing.T, response *httptest.ResponseRecorder) importedPost {
	t.Helper()
	if response.Code != http.StatusOK {
		t.Fatalf("import status = %d: %s", response.Code, response.Body.String())
	}
	var carried importedPost
	if err := json.Unmarshal(response.Body.Bytes(), &carried); err != nil {
		t.Fatalf("decode import: %v", err)
	}
	return carried
}

func TestAnImportBegunFromAnOlderVersionIsRefused(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	writer := stack.contributor(t, "writer@example.com", "publication.writer")
	draft := stack.draftBy(t, writer, "Lumiverse 3 is out")
	decodeImport(t, stack.imported(t, writer, draft.ID, theSameThing))

	stale, err := json.Marshal(map[string]any{
		"version": draft.Version, "markdown": theSameThing,
	})
	if err != nil {
		t.Fatalf("encode import: %v", err)
	}
	response := stack.sent(t, writer, jsonRequest(t,
		http.MethodPost, "/v1/blog/posts/"+draft.ID+"/import", string(stale),
	))
	if response.Code != http.StatusConflict {
		t.Fatalf("import status = %d: %s", response.Code, response.Body.String())
	}
	if refused := refusalOf(t, response); refused.Code != string(blog.BlogErrorCodeStaleVersion) ||
		refused.Version == nil {
		t.Errorf("the refusal reads %+v", refused)
	}
}

func TestAContributorCannotImportIntoAnotherGrantsPost(t *testing.T) {
	t.Parallel()
	stack := newBlogStack(t)
	mine := stack.contributor(t, "writer@example.com", "publication.writer")
	theirs := stack.contributor(t, "other@example.com", "publication.other")
	draft := stack.draftBy(t, mine, "Lumiverse 3 is out")

	body, err := json.Marshal(map[string]any{
		"version": draft.Version, "markdown": theSameThing,
	})
	if err != nil {
		t.Fatalf("encode import: %v", err)
	}
	response := stack.sent(t, theirs, jsonRequest(t,
		http.MethodPost, "/v1/blog/posts/"+draft.ID+"/import", string(body),
	))
	if response.Code != http.StatusForbidden {
		t.Fatalf("import status = %d: %s", response.Code, response.Body.String())
	}
}

func (s blogStack) draftBy(t *testing.T, who contributor, title string) blogPost {
	t.Helper()
	announcement := s.categoryBySlug(t, "announcement")
	return s.startedBy(t, who, fmt.Sprintf(
		`{"categoryId":%q,"title":%q}`, announcement.ID, title,
	))
}
