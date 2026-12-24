package edit_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestABlockSavedWithAScriptAddressIsRefused(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)
	started := apitest.StartCharacter(t, r, session)
	added := apitest.AddedBlock(t, apitest.AddBlock(t, r, session, started.ID, "runs_best_with", "link_list"))

	update := apitest.EditableBlock(added)
	update.Elements[0].Content = json.RawMessage(
		`{"links":[{"label":"Tap me","url":"javascript:alert(1)"}]}`,
	)
	response := apitest.SaveBlock(t, r, session, started.ID, added.ID, update)

	if response.Code != http.StatusBadRequest {
		t.Fatalf("a script address: status = %d, want 400: %s", response.Code, response.Body.String())
	}
}
