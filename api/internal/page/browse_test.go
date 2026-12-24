package page_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
)

func TestSuggestionsMatchWhatTheReaderTypedAndHideAdultWorksWhenHidden(t *testing.T) {
	t.Parallel()
	router, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())
	entries := []struct {
		name  string
		tags  []string
		adult bool
	}{
		{name: "Moon Garden", tags: []string{"Fantasy", "Botanical"}},
		{name: "Quiet Harbor", tags: []string{"fantasy", "Slow Burn"}},
		{name: "Night Court", tags: []string{"Fan Fiction", "Gore"}, adult: true},
	}
	for _, entry := range entries {
		metadata := apitest.ExampleMetadata(entry.name)
		metadata["filename"] = entry.name + ".lumitheme"
		metadata["tags"] = entry.tags
		metadata["isNsfw"] = entry.adult
		apitest.UploadAndFinish(t, router, session, works, metadata, []byte(entry.name))
	}

	cases := []struct {
		query    string
		nsfw     string
		tags     []string
		works    []string
		creators []string
	}{
		{query: "fan", nsfw: "blurred", tags: []string{"fantasy", "fan fiction"},
			works: []string{"Night Court", "Quiet Harbor", "Moon Garden"}},
		{query: "FAN", nsfw: "hidden", tags: []string{"fantasy"}, works: []string{"Quiet Harbor", "Moon Garden"}},
		{query: "court", nsfw: "hidden"},
		{query: "verified", nsfw: "hidden", works: []string{"Quiet Harbor", "Moon Garden"},
			creators: []string{"verified.creator"}},
		{query: "  ", nsfw: "blurred"},
	}
	for _, tc := range cases {
		t.Run(tc.query+" "+tc.nsfw, func(t *testing.T) {
			response := apitest.Send(t, router, httptest.NewRequest(
				http.MethodGet, "/v1/suggestions?nsfw="+tc.nsfw+"&q="+url.QueryEscape(tc.query), nil,
			))
			if response.Code != http.StatusOK {
				t.Fatalf("suggest status = %d, want 200: %s", response.Code, response.Body.String())
			}
			var body struct {
				Works []struct {
					Name string `json:"name"`
				} `json:"works"`
				Creators []struct {
					Handle string `json:"handle"`
				} `json:"creators"`
				Tags []struct {
					Value string `json:"value"`
				} `json:"tags"`
			}
			if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
				t.Fatalf("decode suggestions: %v", err)
			}
			var tags, works, creators []string
			for _, tag := range body.Tags {
				tags = append(tags, tag.Value)
			}
			for _, work := range body.Works {
				works = append(works, work.Name)
			}
			for _, creator := range body.Creators {
				creators = append(creators, creator.Handle)
			}
			if !slices.Equal(tags, tc.tags) || !slices.Equal(works, tc.works) || !slices.Equal(creators, tc.creators) {
				t.Errorf("suggestions for %q = works %v, creators %v, tags %v; want %v, %v, %v",
					tc.query, works, creators, tags, tc.works, tc.creators, tc.tags)
			}
		})
	}
}

func TestSignedInBrowseUsesTheReadersSavedContentPreference(t *testing.T) {
	t.Parallel()
	router, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())
	metadata := apitest.ExampleMetadata("Veiled Garden")
	metadata["_keepDraft"] = true
	metadata["filename"] = "veiled-garden.lumitheme"
	metadata["isNsfw"] = true
	created := apitest.UploadAndFinish(t, router, session, works, metadata, []byte("garden"))
	workID := apitest.WorkIDFromUpload(t, created)
	added := apitest.Send(t, router, apitest.Authorized(apitest.MediaUploadRequest(
		t, workID, "avatar", apitest.PNG(t, 80, 120),
	), session))
	if added.Code != http.StatusCreated {
		t.Fatalf("add cover status = %d, want 201: %s", added.Code, added.Body.String())
	}

	if got := apitest.PublishWork(t, router, session, workID); got.Code != http.StatusOK {
		t.Fatalf("publish media: %d %s", got.Code, got.Body.String())
	}

	saved := apitest.Send(t, router, apitest.AuthorizedJSONRequest(
		t, http.MethodPut, "/v1/account/nsfw-preference", `{"preference":"hidden"}`, session,
	))
	if saved.Code != http.StatusNoContent {
		t.Fatalf("save visibility status = %d, want 204: %s", saved.Code, saved.Body.String())
	}

	type response struct {
		Items []struct {
			Cover *struct {
				URL string `json:"url"`
			} `json:"cover"`
		} `json:"items"`
		Total          int     `json:"total"`
		Suppressed     int     `json:"suppressed"`
		NSFWPreference string  `json:"nsfwPreference"`
		EmptyState     *string `json:"emptyState"`
	}
	read := func(request *http.Request) response {
		t.Helper()
		answer := apitest.Send(t, router, request)
		if answer.Code != http.StatusOK {
			t.Fatalf("browse status = %d, want 200: %s", answer.Code, answer.Body.String())
		}
		var body response
		if err := json.Unmarshal(answer.Body.Bytes(), &body); err != nil {
			t.Fatalf("decode browse response: %v", err)
		}
		return body
	}

	signedIn := read(apitest.Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/works", nil), session,
	))
	if signedIn.Total != 0 || signedIn.Suppressed != 1 || signedIn.NSFWPreference != "hidden" ||
		signedIn.EmptyState == nil || *signedIn.EmptyState != "suppressed" {
		t.Fatalf("signed-in browse = %#v, want the saved hidden preference", signedIn)
	}
	signedOut := read(httptest.NewRequest(http.MethodGet, "/v1/works", nil))
	if signedOut.Total != 1 || signedOut.NSFWPreference != "blurred" || len(signedOut.Items) != 1 ||
		signedOut.Items[0].Cover == nil || !strings.Contains(signedOut.Items[0].Cover.URL, "/grid_blurred/") {
		t.Fatalf("signed-out browse = %#v, want one blurred card", signedOut)
	}
}
