package upload_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	packformat "github.com/Sillyfrogster/Illarin/api/internal/format/pack"
	"github.com/Sillyfrogster/Illarin/api/internal/outside"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

func packRegistry(t *testing.T) *format.Registry {
	t.Helper()
	registry := format.NewRegistry()
	for _, module := range packformat.Modules() {
		if err := registry.Register(module); err != nil {
			t.Fatalf("register %s: %v", module.ID(), err)
		}
	}
	return registry
}

func TestPackPicturesAreCopied(t *testing.T) {
	t.Parallel()
	r, session, works, _ := harness.NewVerifiedUploadRouterWithPool(t, packRegistry(t))
	uploads := upload.NewService(works.Pool(), works, func(_ context.Context, address string, _ int64) ([]byte, string, error) {
		if address != "https://images.example/selene.png" {
			return nil, "", outside.ErrAddress
		}
		return apitest.PNG(t, 96, 96), "image/png", nil
	})
	metadata := apitest.ExampleMetadata("Night shift")
	metadata["filename"] = "night-shift.json"
	started := apitest.Send(t, r, apitest.Authorized(apitest.UploadRequest(t, metadata, []byte(`{
		"packName":"Night shift","loomItems":[],"lumiaItems":[
			{"lumiaName":"Selene","avatarUrl":"https://images.example/selene.png"},
			{"lumiaName":"Ash","avatarUrl":"https://images.example/gone.png"},
			{"lumiaName":"Bram","avatarUrl":"https://images.example/selene.png"}
		]
	}`)), session))
	if started.Code != http.StatusAccepted {
		t.Fatalf("upload = %d: %s", started.Code, started.Body.String())
	}
	if _, err := uploads.ProcessNextUpload(t.Context()); err != nil {
		t.Fatal(err)
	}
	var workID string
	if err := works.Pool().QueryRow(t.Context(), `select id from works`).Scan(&workID); err != nil {
		t.Fatal(err)
	}
	page := apitest.FetchStartedWork(t, r, session, workID)
	if len(page.Media) != 1 {
		t.Fatalf("pictures = %+v, want one kept once", page.Media)
	}
	download := apitest.Send(t, r, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/download/"+workID+"/"+packformat.ID, nil), session))
	var document struct {
		Items []struct{ AvatarURL string } `json:"lumiaItems"`
	}
	if err := json.Unmarshal(download.Body.Bytes(), &document); err != nil || len(document.Items) != 3 {
		t.Fatalf("download = %s", download.Body.String())
	}
	kept := "/media/" + page.Media[0].ID + "/"
	if !strings.HasPrefix(document.Items[0].AvatarURL, kept) || !strings.HasPrefix(document.Items[2].AvatarURL, kept) {
		t.Errorf("addresses = %+v, want the copy", document.Items)
	}
	if document.Items[1].AvatarURL != "https://images.example/gone.png" {
		t.Errorf("address = %q, want the link kept", document.Items[1].AvatarURL)
	}
}

func TestPackKeepsEditsAndImages(t *testing.T) {
	t.Parallel()
	r, session, works, _ := harness.NewVerifiedUploadRouterWithPool(t, packRegistry(t))
	metadata := apitest.ExampleMetadata("Archive companions")
	metadata["filename"] = "companions.json"
	metadata["_keepDraft"] = true
	source := []byte(`{
		"packName":"Archive companions","packAuthor":"A creator","version":2,
		"coverUrl":"https://images.example/pack.png","futureTop":{"kept":true},
		"lumiaItems":[{
			"lumiaName":"Archivist","lumiaDefinition":"Keeps an archive.",
			"lumiaPersonality":"Patient.","lumiaBehavior":"Answers carefully.",
			"avatarUrl":"https://images.example/item.png","genderIdentity":2,
			"authorName":"A creator","version":3,"futureItem":{"kept":true}
		}],"loomItems":[]
	}`)
	workID := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, r, session, works, metadata, source))
	page := apitest.FetchStartedWork(t, r, session, workID)
	if page.Type != "pack" || page.Lifecycle != "draft" || len(page.Parts) == 0 ||
		len(page.Media) != 0 {
		t.Fatalf("imported Pack page = %+v", page)
	}

	added := apitest.Send(t, r, apitest.Authorized(apitest.MediaUploadRequest(
		t, workID, "pack_item", apitest.PNG(t, 96, 96),
	), session))
	if added.Code != http.StatusCreated {
		t.Fatalf("add Pack item image = %d, want 201: %s", added.Code, added.Body.String())
	}
	var itemImage struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(added.Body.Bytes(), &itemImage); err != nil {
		t.Fatalf("decode Pack item image: %v", err)
	}

	body := apitest.PartSave{Content: page.Parts["pack_items"].Content}
	var content struct {
		Schema  string                   `json:"schema"`
		Records []map[string]interface{} `json:"records"`
	}
	if err := json.Unmarshal(body.Content, &content); err != nil {
		t.Fatalf("decode Pack records: %v", err)
	}
	content.Records[0]["lumiaBehavior"] = "Answers with source notes."
	content.Records[0]["avatarUrl"] = itemImage.ID
	body.Content = json.RawMessage(apitest.JSONText(t, content))
	if saved := apitest.SavePartWith(t, r, session, workID, "pack_items", body); saved.Code != http.StatusOK {
		t.Fatalf("save edited Pack item = %d, want 200: %s", saved.Code, saved.Body.String())
	}

	cover := apitest.Send(t, r, apitest.Authorized(apitest.MediaUploadRequest(
		t, workID, "avatar", apitest.PNG(t, 800, 1000),
	), session))
	if cover.Code != http.StatusCreated {
		t.Fatalf("add Pack cover = %d, want 201: %s", cover.Code, cover.Body.String())
	}
	var coverImage struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(cover.Body.Bytes(), &coverImage); err != nil {
		t.Fatalf("decode Pack cover: %v", err)
	}

	request := httptest.NewRequest(
		http.MethodGet, "/download/"+workID+"/"+packformat.ID, nil,
	)
	download := apitest.Send(t, r, apitest.Authorized(request, session))
	if download.Code != http.StatusOK {
		t.Fatalf("download edited Pack = %d, want 200: %s", download.Code, download.Body.String())
	}
	var document struct {
		CoverURL string `json:"coverUrl"`
		Future   struct {
			Kept bool `json:"kept"`
		} `json:"futureTop"`
		Items []struct {
			Behavior  string `json:"lumiaBehavior"`
			AvatarURL string `json:"avatarUrl"`
			Future    struct {
				Kept bool `json:"kept"`
			} `json:"futureItem"`
		} `json:"lumiaItems"`
	}
	if err := json.Unmarshal(download.Body.Bytes(), &document); err != nil {
		t.Fatalf("decode downloaded Pack: %v", err)
	}
	if len(document.Items) != 1 {
		t.Fatalf("downloaded Pack items = %+v, want one", document.Items)
	}
	coverPath, coverQuery, coverSigned := strings.Cut(document.CoverURL, "?")
	itemPath, itemQuery, itemSigned := strings.Cut(document.Items[0].AvatarURL, "?")
	if !strings.HasPrefix(coverPath, "/media/"+coverImage.ID+"/detail/") || !coverSigned ||
		!strings.Contains(coverQuery, "signature=") ||
		!strings.HasPrefix(itemPath, "/media/"+itemImage.ID+"/detail/") || !itemSigned ||
		!strings.Contains(itemQuery, "signature=") ||
		document.Items[0].Behavior != "Answers with source notes." ||
		!document.Future.Kept || !document.Items[0].Future.Kept {
		t.Fatalf("downloaded Pack lost edits, media URLs, or preserved fields: %+v", document)
	}
	if served := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, document.Items[0].AvatarURL, nil)); served.Code != http.StatusOK {
		t.Fatalf("downloaded Pack item image status = %d, want 200: %s", served.Code, served.Body.String())
	}
}

func TestDeadLinkKeepsPackPicture(t *testing.T) {
	t.Parallel()
	works, _ := apitest.WorksWithRegistry(t, packRegistry(t))
	owner := apitest.Owner(t, works, "night.shift")
	dead := false
	uploads := upload.NewService(works.Pool(), works, func(context.Context, string, int64) ([]byte, string, error) {
		if dead {
			return nil, "", outside.ErrAddress
		}
		return apitest.PNG(t, 96, 96), "image/png", nil
	})
	pack := func(behavior, link string) *strings.Reader {
		return strings.NewReader(`{"packName":"Night shift","loomItems":[],"lumiaItems":[
			{"lumiaName":"Selene","lumiaBehavior":"` + behavior + `","avatarUrl":"https://images.example/` + link + `"}]}`)
	}
	started, err := uploads.AcceptUpload(t.Context(), upload.UploadInput{OwnerID: owner, Filename: "night.json", File: pack("Waits.", "selene.png")})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := uploads.ProcessNextUpload(t.Context()); err != nil {
		t.Fatal(err)
	}
	var workID uuid.UUID
	if err := works.Pool().QueryRow(t.Context(), `select work_id from upload_operations where id = $1`, started.ID).Scan(&workID); err != nil {
		t.Fatal(err)
	}
	picture := func() string {
		var id string
		if err := works.Pool().QueryRow(t.Context(), `
			select coalesce(kept.media_id::text, '') from work_parts part
			  left join work_version_media kept on kept.version_id = part.version_id
			   and kept.media_id::text = part.content #>> '{records,0,avatarUrl}'
			 where part.role = 'pack_items' and part.version_id = draft_of($1)`, workID).Scan(&id); err != nil {
			t.Fatalf("read the item's picture: %v", err)
		}
		return id
	}
	before := picture()

	dead = true
	replace := func(link string) {
		t.Helper()
		candidate := &work.Candidate{}
		if err := works.Pool().QueryRow(t.Context(), `select drafted_changes_version from works where id = $1`, workID).Scan(&candidate.Version); err != nil {
			t.Fatal(err)
		}
		staged, err := uploads.AcceptOriginalFile(t.Context(), upload.OriginalFileInput{
			OwnerID: owner, WorkID: workID, Filename: "night.json", File: pack("Listens.", link),
		}, candidate)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := uploads.ProcessNextUpload(t.Context()); err != nil {
			t.Fatal(err)
		}
		if _, err := uploads.AcceptReplacement(t.Context(), owner, workID, staged.ID, candidate, nil, false); err != nil {
			t.Fatal(err)
		}
	}
	replace("selene.png")
	if after := picture(); before == "" || after != before {
		t.Errorf("picture = %q, want %q kept", after, before)
	}
	replace("new.png")
	if after := picture(); after != "" {
		t.Errorf("a new dead link shows the old picture %s", after)
	}
}
