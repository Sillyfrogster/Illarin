package upload_test

import (
	"bytes"
	"net/http"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestUploadSizeLimit(t *testing.T) {
	t.Parallel()
	const limit = 1024
	for _, test := range []struct {
		name   string
		size   int
		length int64
		want   int
	}{
		{"exactly the limit", limit, 0, http.StatusAccepted},
		{"over the limit", limit * 8, 0, http.StatusRequestEntityTooLarge},
		{"over it with no stated length", limit * 8, -1, http.StatusRequestEntityTooLarge},
	} {
		t.Run(test.name, func(t *testing.T) {
			r, session := harness.NewVerifiedRouterWith(t, limit, api.DefaultDeadlines())
			request := apitest.Authorized(
				apitest.UploadRequest(t, apitest.ExampleMetadata("Sized"), bytes.Repeat([]byte("a"), test.size)), session,
			)
			if test.length != 0 {
				request.ContentLength = test.length
			}
			if got := apitest.Send(t, r, request); got.Code != test.want {
				t.Fatalf("status = %d, want %d: %s", got.Code, test.want, got.Body.String())
			}
		})
	}
}
