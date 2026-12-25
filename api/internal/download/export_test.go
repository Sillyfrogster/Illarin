package download_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func formatLine(t *testing.T, menu []apitest.DownloadFormat, formatID string) apitest.DownloadFormat {
	t.Helper()
	for _, choice := range menu {
		if choice.Format == formatID {
			return choice
		}
	}
	t.Fatalf("%s is not on the menu: %+v", formatID, menu)
	return apitest.DownloadFormat{}
}

func losses(choice apitest.DownloadFormat) []apitest.RoleVerdict {
	lost := make([]apitest.RoleVerdict, 0, len(choice.Roles))
	for _, role := range choice.Roles {
		if role.Verdict != "carried" {
			lost = append(lost, role)
		}
	}
	return lost
}

func TestTheLossReportIsCheckedAgainstTheWorkAndNotTheFormat(t *testing.T) {
	t.Parallel()
	r, session, works := harness.NewCharacterUploadRouter(t)
	workID := apitest.UploadedCharacterID(t, r, session, works, apitest.PlainCard)

	plain := apitest.DownloadMenu(t, r, session, workID)
	if len(plain) != 3 {
		t.Fatalf("menu = %+v, want all three character formats", plain)
	}
	if lost := losses(formatLine(t, plain, "chara_card_v2")); len(lost) != 0 {
		t.Fatalf("CCv2 reported %+v for a card that has none of what it drops", lost)
	}

	apitest.GiveExpressions(t, r, session, workID)

	withImages := apitest.DownloadMenu(t, r, session, workID)
	lost := losses(formatLine(t, withImages, "chara_card_v2"))
	if len(lost) != 1 || lost[0].Role != "expressions" || lost[0].Verdict != "dropped" {
		t.Fatalf("CCv2 losses = %+v, want the expressions dropped", lost)
	}
	if lost[0].Sample.Count != 1 || len(lost[0].Sample.Images) != 1 {
		t.Errorf("sample = %+v, want the picture that is at stake", lost[0].Sample)
	}
	if len(withImages) != 3 {
		t.Fatalf("menu = %+v, want the lossy format still offered", withImages)
	}
}

func roleVerdictNamed(t *testing.T, choice apitest.DownloadFormat, role string) apitest.RoleVerdict {
	t.Helper()
	for _, found := range choice.Roles {
		if found.Role == role {
			return found
		}
	}
	t.Fatalf("%s has no verdict for %s: %+v", choice.Format, role, choice.Roles)
	return apitest.RoleVerdict{}
}

func TestADownloadGivesNotesPicturesAnAddressThatWorksAnywhere(t *testing.T) {
	t.Parallel()
	r, session, works := harness.NewCharacterUploadRouter(t)
	workID := apitest.UploadedCharacterID(t, r, session, works, apitest.PlainCard)
	picture := apitest.UploadedImageID(t, r, session, workID, "notes", apitest.PNG(t, 64, 64))
	notes := "Before ![Ana](media:" + picture + "){50%} after"
	added := apitest.AddedBlock(t, apitest.AddBlock(t, r, session, workID, "author_notes", "prose"))
	body := apitest.EditableBlock(added)
	body.Elements[0].Content, _ = json.Marshal(map[string]string{"text": notes})
	if saved := apitest.SaveBlock(t, r, session, workID, added.ID, body); saved.Code != http.StatusOK {
		t.Fatalf("save the notes: %d %s", saved.Code, saved.Body.String())
	}
	apitest.PublishCharacter(t, r, session, workID)

	card := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/download/"+workID+"/chara_card_v3", nil))
	var file struct {
		Data struct {
			Notes string `json:"creator_notes"`
		} `json:"data"`
	}
	if err := json.Unmarshal(card.Body.Bytes(), &file); err != nil {
		t.Fatalf("read the card: %d %v", card.Code, err)
	}
	_, address, _ := strings.Cut(file.Data.Notes, "](")
	address, rest, _ := strings.Cut(address, ")")
	if !strings.Contains(address, "/media/"+picture+"/") || rest != "{50%} after" {
		t.Fatalf("the file's notes = %q", file.Data.Notes)
	}
	found, _ := url.Parse(address)
	shown := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, found.RequestURI(), nil))
	if shown.Code != http.StatusOK {
		t.Errorf("%s answers %d", address, shown.Code)
	}
}
