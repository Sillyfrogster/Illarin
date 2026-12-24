package upload_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

type shelfPiece struct {
	ID      string `json:"id"`
	Kind    string `json:"kind"`
	Section string `json:"section"`
	Heading string `json:"heading"`
	Text    string `json:"text"`
	Address string `json:"address"`
	Name    string `json:"name"`
	BlockID string `json:"blockId"`
	Media   *struct {
		ID       string `json:"id"`
		ThumbURL string `json:"thumbUrl"`
	} `json:"media"`
}

type shelfImport struct {
	ID     string       `json:"id"`
	Source string       `json:"source"`
	Title  string       `json:"title"`
	Pieces []shelfPiece `json:"pieces"`
}

func readShelf(t *testing.T, r http.Handler, session *http.Cookie, workID string) []shelfImport {
	t.Helper()
	response := apitest.Send(t, r, apitest.Authorized(httptest.NewRequest(http.MethodGet, "/v1/works/"+workID+"/shelf", nil), session))
	if response.Code != http.StatusOK {
		t.Fatalf("read the shelf = %d: %s", response.Code, response.Body.String())
	}
	var shelf struct {
		Imports []shelfImport `json:"imports"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &shelf); err != nil {
		t.Fatalf("decode the shelf: %v", err)
	}
	return shelf.Imports
}

func shelfPieces(t *testing.T, r http.Handler, session *http.Cookie, workID string) []shelfPiece {
	t.Helper()
	pieces := []shelfPiece{}
	for _, held := range readShelf(t, r, session, workID) {
		pieces = append(pieces, held.Pieces...)
	}
	return pieces
}
