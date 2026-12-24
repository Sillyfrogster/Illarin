package download_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/google/uuid"
)

func TestPrivateBlockEditsKeepThePublishedDownloadAndUpload(t *testing.T) {
	t.Parallel()
	r, session, works := harness.NewCharacterUploadRouter(t)
	source := []byte(`{
		"spec":"chara_card_v3","spec_version":"3.0",
		"data":{"name":"Ana","description":"Before","first_mes":"Hello",
			"extensions": { "third_party": { "keep": true, "order": [3,1,2] } }}
	}`)
	metadata := apitest.ExampleMetadata("Ana")
	metadata["filename"] = "ana.json"
	workID := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, r, session, works, metadata, source))

	page := apitest.FetchStartedWork(t, r, session, workID)
	core := apitest.EditableBlock(apitest.BlockNamed(t, page.Blocks, "character_core"))
	core.Elements[0].Content = json.RawMessage(`{"text":"After"}`)
	saved := apitest.SaveBlock(t, r, session, workID, apitest.BlockNamed(t, page.Blocks, "character_core").ID, core)
	if saved.Code != http.StatusOK {
		t.Fatalf("save the description: %d %s", saved.Code, saved.Body.String())
	}

	download := apitest.Send(t, r, httptest.NewRequest(
		http.MethodGet, "/download/"+workID+"/chara_card_v3", nil,
	))
	if download.Code != http.StatusOK {
		t.Fatalf("download status = %d, want 200: %s", download.Code, download.Body.String())
	}
	var card struct {
		Data struct {
			Description string          `json:"description"`
			Extensions  json.RawMessage `json:"extensions"`
		} `json:"data"`
	}
	if err := json.Unmarshal(download.Body.Bytes(), &card); err != nil {
		t.Fatalf("read the downloaded card: %v", err)
	}
	if card.Data.Description != "Before" {
		t.Fatalf("downloaded description = %q, want the published text", card.Data.Description)
	}
	var sourceCard struct {
		Data struct {
			Extensions json.RawMessage `json:"extensions"`
		} `json:"data"`
	}
	if err := json.Unmarshal(source, &sourceCard); err != nil {
		t.Fatalf("read the source fixture: %v", err)
	}
	if !bytes.Equal(apitest.CompactJSON(t, card.Data.Extensions), apitest.CompactJSON(t, sourceCard.Data.Extensions)) {
		t.Fatalf("third-party extensions changed\n got: %s\nwant: %s",
			card.Data.Extensions, sourceCard.Data.Extensions)
	}

	storedSource, err := works.OpenSource(context.Background(), uuid.MustParse(workID))
	if err != nil {
		t.Fatalf("OpenSource: %v", err)
	}
	storedBytes, readErr := io.ReadAll(storedSource)
	closeErr := storedSource.Close()
	if readErr != nil || closeErr != nil || !bytes.Equal(storedBytes, source) {
		t.Fatalf("the upload changed: read %v, close %v", readErr, closeErr)
	}
}

func TestUnverifiedSourceTypeDownloadsAsAnOpaqueAttachment(t *testing.T) {
	t.Parallel()
	r, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())

	payload := []byte(`<script>alert(1)</script>`)

	metadata := apitest.ExampleMetadata("Evil")
	metadata["filename"] = "evil.lumitheme"
	rec := apitest.UploadAndFinish(t, r, session, works, metadata, payload)

	var created struct {
		Work *struct {
			ID string `json:"id"`
		} `json:"work"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if created.Work == nil {
		t.Fatal("completed upload has no work")
	}

	rec = httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/download/"+created.Work.ID, nil))

	if got := rec.Header().Get("Content-Type"); got != "application/octet-stream" {
		t.Errorf("Content-Type = %q, want application/octet-stream", got)
	}
	if got := rec.Header().Get("Content-Disposition"); got != `attachment; filename=evil.lumitheme` {
		t.Errorf("Content-Disposition = %q, want an attachment with the uploaded filename", got)
	}
	if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("X-Content-Type-Options = %q, want nosniff", got)
	}
	if got := rec.Header().Get("Cache-Control"); got != "" {
		t.Errorf("Cache-Control = %q, download URLs must not be immutable", got)
	}
}

func TestFilenameExtensionAndDeclaredTypeCannotMakeAnUnknownSVGImportable(t *testing.T) {
	t.Parallel()
	registry := format.NewRegistry()
	if err := registry.Register(apitest.NeverMatchesModule{}); err != nil {
		t.Fatalf("register non-matching module: %v", err)
	}
	r, session, works := harness.NewVerifiedUploadRouter(t, registry)
	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	apitest.WriteMetadataPart(t, form, apitest.ExampleMetadata("Matched image"))
	header := textproto.MIMEHeader{}
	header.Set("Content-Disposition", `form-data; name="file"; filename="matched.png"`)
	header.Set("Content-Type", "image/jpeg")
	part, err := form.CreatePart(header)
	if err != nil {
		t.Fatalf("create file part: %v", err)
	}
	if _, err := part.Write([]byte(`<svg xmlns="http://www.w3.org/2000/svg"><script /></svg>`)); err != nil {
		t.Fatalf("write file part: %v", err)
	}
	if err := form.Close(); err != nil {
		t.Fatalf("close form: %v", err)
	}
	request := httptest.NewRequest(http.MethodPost, "/v1/works", body)
	request.Header.Set("Content-Type", form.FormDataContentType())
	accepted := apitest.Send(t, r, apitest.Authorized(request, session))
	if accepted.Code != http.StatusAccepted {
		t.Fatalf("upload status = %d, want 202", accepted.Code)
	}
	if processed, err := apitest.Uploads(works).ProcessNextUpload(request.Context()); err != nil || !processed {
		t.Fatalf("process upload = %v, %v; want true, nil", processed, err)
	}

	removedCompletion := apitest.Send(t, r, apitest.AuthorizedJSONRequest(
		t, http.MethodPatch, accepted.Header().Get("Location"),
		`{"type":"theme","name":"Matched image"}`, session,
	))
	if removedCompletion.Code != http.StatusNotFound {
		t.Fatalf("removed completion route status = %d, want 404", removedCompletion.Code)
	}
	poll := apitest.Send(t, r, apitest.Authorized(
		httptest.NewRequest(http.MethodGet, accepted.Header().Get("Location"), nil), session,
	))
	var operation struct {
		Failure *struct {
			Reason string `json:"reason"`
		} `json:"failure"`
	}
	if err := json.Unmarshal(poll.Body.Bytes(), &operation); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if operation.Failure == nil || operation.Failure.Reason != "unsupported_format" {
		t.Fatalf("failure = %#v, want unsupported_format", operation.Failure)
	}
}
