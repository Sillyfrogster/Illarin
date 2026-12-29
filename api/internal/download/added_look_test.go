package download_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestAddedLookInDownload(t *testing.T) {
	t.Parallel()
	archive := uploadedArchive(t)
	cover := apitest.UploadedImageID(t, archive.r, archive.session, archive.workID, "avatar", apitest.PNG(t, 70, 90))
	picture := apitest.PNG(t, 60, 80)
	look := apitest.UploadedImageID(t, archive.r, archive.session, archive.workID, "avatar_alt", picture)
	saved := apitest.SavePart(t, archive.r, archive.session, archive.workID, "looks",
		`{"images":[{"mediaId":"`+look+`","name":"Winter","look":{"description":"Wrapped in wool"}}]}`)
	if saved.Code != http.StatusOK {
		t.Fatalf("save the look: %d %s", saved.Code, saved.Body.String())
	}
	apitest.PublishCharacter(t, archive.r, archive.session, archive.workID)

	page := apitest.Send(t, archive.r, httptest.NewRequest(http.MethodGet, "/v1/works/"+archive.workID, nil))
	var shown struct {
		Media []struct {
			ID      string `json:"id"`
			IsCover bool   `json:"isCover"`
		} `json:"media"`
	}
	if err := json.Unmarshal(page.Body.Bytes(), &shown); err != nil {
		t.Fatal(err)
	}
	for _, one := range shown.Media {
		if one.IsCover != (one.ID == cover) {
			t.Errorf("picture %s is the cover: %t", one.ID, one.IsCover)
		}
	}

	written := apitest.Send(t, archive.r, httptest.NewRequest(http.MethodGet, "/download/"+archive.workID+"/charx", nil))
	files := zipFiles(t, written.Body.Bytes())
	var modules struct {
		Looks []struct{ ID, Label, Path string } `json:"alternate_avatars"`
	}
	if err := json.Unmarshal([]byte(files["lumiverse_modules.json"]), &modules); err != nil {
		t.Fatal(err)
	}
	if len(modules.Looks) != 1 || modules.Looks[0].Label != "Winter" || files[modules.Looks[0].Path] != string(picture) {
		t.Errorf("looks in the file = %+v, want Winter with its picture", modules.Looks)
	}
}
