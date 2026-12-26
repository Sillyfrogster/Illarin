package page_test

import (
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
)

func TestUploadDefaultsToListed(t *testing.T) {
	t.Parallel()
	for _, test := range []struct {
		name       string
		visibility work.Visibility
		want       string
	}{
		{name: "omitted", want: "listed"},
		{name: "explicit unlisted", visibility: work.VisibilityUnlisted, want: "unlisted"},
	} {
		t.Run(test.name, func(t *testing.T) {
			router, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())
			workID := apitest.UploadVisibilityTestWork(t, router, session, works, test.visibility)

			page := apitest.FetchWorkPage(t, router, "/v1/works/"+workID)
			if page.Visibility != test.want {
				t.Fatalf("visibility = %q, want %q", page.Visibility, test.want)
			}
		})
	}
}
