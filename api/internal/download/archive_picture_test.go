package download_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

const (
	userPicture = "assets/other/image/2.png"
	oldPicture  = "assets/other/image/1.png"
	iconCard    = `{"spec":"chara_card_v3","spec_version":"3.0","data":{"name":"Fern","description":"Tends the beds.","first_mes":"Mind the roses.",
		"assets":[{"type":"user_icon","uri":"embeded://assets/other/image/2.png","name":"You","ext":"png"},
		          {"type":"x_gallery","uri":"embeded://assets/other/image/1.png","name":"Shed","ext":"png"}]}}`
)

type archivePictures struct {
	r       *gin.Engine
	session *http.Cookie
	workID  string
	icon    []byte
	works   *work.Service
}

func uploadedArchive(t *testing.T) archivePictures {
	t.Helper()
	r, session, works := harness.NewCharacterUploadRouter(t)
	icon := apitest.PNG(t, 40, 60)
	metadata := apitest.ExampleMetadata("Fern")
	metadata["filename"] = "fern.charx"
	metadata["_keepDraft"] = true
	workID := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, r, session, works, metadata,
		apitest.ExtensionZip(t, map[string]string{
			"card.json": iconCard, userPicture: string(icon), oldPicture: string(apitest.PNG(t, 30, 30)),
		})))
	return archivePictures{r: r, session: session, workID: workID, icon: icon, works: works}
}

func (a archivePictures) address() string {
	return "/v1/works/" + a.workID + "/preserved-picture?name=" + url.QueryEscape("archive:"+userPicture)
}

func (a archivePictures) addToGallery(t *testing.T, choice string) {
	t.Helper()
	added := apitest.Send(t, a.r, apitest.Authorized(httptest.NewRequest(http.MethodPost, a.address(), nil), a.session))
	if added.Code != http.StatusCreated {
		t.Fatalf("add the picture: %d %s", added.Code, added.Body.String())
	}
	var media struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(added.Body.Bytes(), &media); err != nil {
		t.Fatal(err)
	}
	other := apitest.UploadedImageID(t, a.r, a.session, a.workID, "gallery", apitest.PNG(t, 50, 50))
	pictures := `{"images":[{"mediaId":"` + other + `","name":"New"},{"mediaId":"` + media.ID + `"` + choice + `}]}`
	if saved := apitest.SavePart(t, a.r, a.session, a.workID, "gallery", pictures); saved.Code != http.StatusOK {
		t.Fatalf("save the gallery: %d %s", saved.Code, saved.Body.String())
	}
	apitest.PublishCharacter(t, a.r, a.session, a.workID)
}

func countOf(carried []carriedImage, data []byte) (count int, last carriedImage) {
	for _, one := range carried {
		if bytes.Equal(one.data, data) {
			count, last = count+1, one
		}
	}
	return count, last
}

func TestArchivePictureWrittenOnce(t *testing.T) {
	t.Parallel()
	archive := uploadedArchive(t)
	archive.addToGallery(t, `,"name":"Me"`)

	carried := imagesInDownload(t, archive.r, archive.workID, "charx")
	if count, found := countOf(carried, archive.icon); count != 1 || found.workType != "user_icon" || found.name != "Me" {
		t.Errorf("the picture is in the archive %d times as %s %q, want once in its own place", count, found.workType, found.name)
	}
	if !carriesImage(carried, "New", apitest.PNG(t, 50, 50)) {
		t.Errorf("the other gallery picture is missing: %v", describe(carried))
	}
	inline := imagesInDownload(t, archive.r, archive.workID, "chara_card_v3")
	if count, _ := countOf(inline, archive.icon); count != 1 {
		t.Errorf("the card holds the picture %d times, want once", count)
	}
}

func TestLeftOutArchivePicture(t *testing.T) {
	t.Parallel()
	archive := uploadedArchive(t)
	archive.addToGallery(t, `,"omitFromDownloads":true`)

	carried := imagesInDownload(t, archive.r, archive.workID, "charx")
	if count, _ := countOf(carried, archive.icon); count != 0 {
		t.Errorf("the picture left out is in the archive %d times", count)
	}
}

func TestArchivePictureIsPrivate(t *testing.T) {
	t.Parallel()
	archive := uploadedArchive(t)
	stranger := apitest.SignUp(t, archive.r, "other@example.com", "other")
	if _, err := archive.works.Pool().Exec(t.Context(), `update users set email_verified_at = now()`); err != nil {
		t.Fatal(err)
	}
	for name, want := range map[string]int{"owner": http.StatusOK, "stranger": http.StatusNotFound, "visitor": http.StatusUnauthorized} {
		request := httptest.NewRequest(http.MethodGet, archive.address(), nil)
		if name != "visitor" {
			request = apitest.Authorized(request, map[string]*http.Cookie{"owner": archive.session, "stranger": stranger}[name])
		}
		if got := apitest.Send(t, archive.r, request).Code; got != want {
			t.Errorf("%s got %d, want %d", name, got, want)
		}
	}
}
