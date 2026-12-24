package upload_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

const pastedMarkdown = "# Wren\n\nA lighthouse keeper who talks to gulls.\n\n![Wren](https://example.com/wren.png)\n\n" +
	"## Backstory\n\nWren grew up on the rocks.\n\n### Early years\n\nShe learned to swim first.\n\n" +
	"## Relationships\n\n- The gulls\n- Her brother\n\n![Brother](https://example.com/brother.png)\n"

func addMarkdown(t *testing.T, r http.Handler, session *http.Cookie, workID, markdown string) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(map[string]string{"markdown": markdown})
	if err != nil {
		t.Fatalf("encode the markdown: %v", err)
	}
	request := httptest.NewRequest(http.MethodPost, "/v1/works/"+workID+"/shelf", strings.NewReader(string(body)))
	request.Header.Set("Content-Type", "application/json")
	return apitest.Send(t, r, apitest.Authorized(request, session))
}

func draftedVersion(t *testing.T, r http.Handler, session *http.Cookie, workID string) int64 {
	t.Helper()
	response := apitest.Send(t, r, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/works/"+workID+"?draftedChanges=true", nil), session))
	var page struct {
		DraftedChangesVersion int64 `json:"draftedChangesVersion"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &page); err != nil {
		t.Fatalf("decode the drafted page: %v", err)
	}
	return page.DraftedChangesVersion
}

func TestAnotherAccountCannotReachTheShelf(t *testing.T) {
	t.Parallel()
	r, session, _, pool := harness.NewExtensionRouter(t)
	workID := apitest.StartCharacter(t, r, session).ID
	if added := addMarkdown(t, r, session, workID, pastedMarkdown); added.Code != http.StatusCreated {
		t.Fatalf("paste = %d: %s", added.Code, added.Body.String())
	}
	piece := shelfPieces(t, r, session, workID)[0]
	stranger := apitest.AddVerifiedUser(t, r, pool, "stranger@example.com", "stranger")

	read := apitest.Send(t, r, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/works/"+workID+"/shelf", nil), stranger))
	if read.Code != http.StatusNotFound {
		t.Errorf("stranger reads the shelf = %d: %s", read.Code, read.Body.String())
	}
	version := fmt.Sprint(draftedVersion(t, r, session, workID))
	place := httptest.NewRequest(http.MethodPost, "/v1/works/"+workID+"/shelf/pieces/"+piece.ID+"/place",
		strings.NewReader(`{"position":0}`))
	place.Header.Set("Content-Type", "application/json")
	place.Header.Set("X-Drafted-Changes-Version", version)
	if placed := apitest.Send(t, r, apitest.Authorized(place, stranger)); placed.Code != http.StatusNotFound {
		t.Errorf("stranger places a piece = %d: %s", placed.Code, placed.Body.String())
	}
	if added := addMarkdown(t, r, stranger, workID, "Not yours."); added.Code != http.StatusNotFound {
		t.Errorf("stranger pastes = %d: %s", added.Code, added.Body.String())
	}
	letGoRequest := httptest.NewRequest(http.MethodDelete, "/v1/works/"+workID+"/shelf/pieces/"+piece.ID, nil)
	letGoRequest.Header.Set("X-Drafted-Changes-Version", version)
	letGo := apitest.Send(t, r, apitest.Authorized(letGoRequest, stranger))
	if letGo.Code != http.StatusNotFound {
		t.Errorf("stranger lets a piece go = %d: %s", letGo.Code, letGo.Body.String())
	}
	if left := shelfPieces(t, r, session, workID); len(left) != 6 {
		t.Errorf("shelf after the stranger = %d pieces, want all 6", len(left))
	}
}
