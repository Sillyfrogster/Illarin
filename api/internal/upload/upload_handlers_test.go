package upload_test

import (
	"bytes"
	"net/http"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestUploadOverTheCeilingIsRefused(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouterWith(t, 64, api.DefaultDeadlines())

	rec := apitest.Send(t, r, apitest.Authorized(
		apitest.UploadRequest(t, apitest.ExampleMetadata("Huge"), bytes.Repeat([]byte("a"), 1024)), session,
	))

	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d, want 413. body: %s", rec.Code, rec.Body.String())
	}
}

func TestUploadAtTheCeilingIsAccepted(t *testing.T) {
	t.Parallel()
	req := apitest.UploadRequest(t, apitest.ExampleMetadata("Exactly"), bytes.Repeat([]byte("a"), 1024))
	r, session := harness.NewVerifiedRouterWith(t, 1024, api.DefaultDeadlines())

	rec := apitest.Send(t, r, apitest.Authorized(req, session))

	if rec.Code != http.StatusAccepted {
		t.Fatalf("status = %d, want 202: a file of exactly the ceiling fits. body: %s",
			rec.Code, rec.Body.String())
	}
}

func TestUploadIsCutOffWhenItsLengthIsUnknown(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouterWith(t, 512, api.DefaultDeadlines())

	req := apitest.UploadRequest(t, apitest.ExampleMetadata("Unstated"), bytes.Repeat([]byte("a"), 4096))
	req.ContentLength = -1
	apitest.Authorized(req, session)

	rec := apitest.Send(t, r, req)

	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d, want 413. body: %s", rec.Code, rec.Body.String())
	}
}
