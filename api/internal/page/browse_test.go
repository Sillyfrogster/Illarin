package page_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/download"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	"github.com/google/uuid"
)

type browseModule struct{}

func (browseModule) ID() string { return "browse_card" }
func (browseModule) Declaration() format.Declaration {
	return apitest.ReaderDeclaration("browse_card", "character")
}
func (browseModule) Match(file format.Inspection) (format.Match, bool) {
	if len(file.Payloads) == 0 {
		return format.Match{}, false
	}
	return format.CompatibilityMatch(file.Payloads[0]), true
}
func (browseModule) Parse(_ context.Context, file format.Inspection, _ format.Match) (format.Parsed, error) {
	elements := []block.Element{
		{Type: block.TypeProse, Role: block.RoleDescription, Content: block.Prose{Text: "Test description"}},
		{Type: block.TypeTextSet, Role: block.RoleGreetings, Content: block.TextSet{Texts: []block.TextItem{{ID: block.NewItemID(), Text: "Hello"}}}},
	}
	if entries, ok := file.Payloads[0].String("lorebook"); ok {
		elements = append(elements, block.Element{
			Type: block.TypeEntryTable, Role: block.RoleLorebookEntries,
			Content: block.EntryTable{Entries: []block.Entry{{
				ID: block.NewItemID(), Name: entries, Keys: []string{entries},
				Text: entries, Enabled: true,
			}}},
		})
	}
	return format.Parsed{Type: "character", Format: "browse_card", Elements: elements}, nil
}

func TestBrowseReturnsOnlyCardContentAndTheReadersEffectiveCount(t *testing.T) {
	t.Parallel()
	router, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())
	metadata := apitest.ExampleMetadata("Velvet Night")
	metadata["filename"] = "velvet-night.lumitheme"
	metadata["blurb"] = "A quiet midnight theme."
	metadata["tags"] = []string{"Midnight"}
	metadata["isNsfw"] = true
	finished := apitest.UploadAndFinish(t, router, session, works, metadata, []byte("theme"))
	if finished.Code != http.StatusOK {
		t.Fatalf("finish upload status = %d, want 200: %s", finished.Code, finished.Body.String())
	}
	workID := apitest.WorkIDFromUpload(t, finished)
	gallery := apitest.Send(t, router, apitest.Authorized(apitest.MediaUploadRequest(
		t, workID, "gallery", apitest.PNG(t, 400, 300),
	), session))
	if gallery.Code != http.StatusCreated {
		t.Fatalf("add gallery status = %d, want 201: %s", gallery.Code, gallery.Body.String())
	}

	response := apitest.Send(t, router, httptest.NewRequest(
		http.MethodGet, "/v1/works?nsfw=blurred", nil,
	))
	if response.Code != http.StatusOK {
		t.Fatalf("browse status = %d, want 200: %s", response.Code, response.Body.String())
	}

	var body struct {
		Items      []map[string]any `json:"items"`
		Total      int              `json:"total"`
		Suppressed int              `json:"suppressed"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode browse response: %v", err)
	}
	if body.Total != 1 || body.Suppressed != 0 || len(body.Items) != 1 {
		t.Fatalf("browse counts = total %d, suppressed %d, items %d; want 1, 0, 1",
			body.Total, body.Suppressed, len(body.Items))
	}
	wantKeys := map[string]bool{
		"id": true, "name": true, "blurb": true, "creator": true, "type": true,
		"isNsfw": true, "cover": true, "kind": true, "apps": true,
		"viewCount": true, "downloadCount": true, "tags": true,
	}
	for key := range body.Items[0] {
		if !wantKeys[key] {
			t.Errorf("browse card exposed %q; cards carry no catalog or format internals", key)
		}
	}
	if body.Items[0]["name"] != "Velvet Night" ||
		body.Items[0]["creator"] != "verified.creator" ||
		body.Items[0]["type"] != "character" || body.Items[0]["isNsfw"] != true {
		t.Errorf("browse card = %#v", body.Items[0])
	}
	if cover, present := body.Items[0]["cover"]; !present || cover != nil {
		t.Errorf("coverless card cover = %#v, present %v; want an explicit null", cover, present)
	}
	wantTags := []any{map[string]any{"label": "Midnight", "value": "midnight"}}
	if !reflect.DeepEqual(body.Items[0]["tags"], wantTags) {
		t.Errorf("card tags = %#v, want %#v", body.Items[0]["tags"], wantTags)
	}
}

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

func TestSearchFindsEveryWordInNamesBlurbsTagsAndCreators(t *testing.T) {
	t.Parallel()
	router, session, works := harness.NewVerifiedUploadRouter(t, format.NewRegistry())
	entries := []struct {
		name        string
		blurb       string
		tags        []string
		sourceBytes string
	}{
		{
			name: "Moon Garden", blurb: "A place for patient stories.",
			tags: []string{"Botanical", "Original Character"}, sourceBytes: "buried-prompt-word",
		},
		{
			name: "Quiet Harbor", blurb: "Moonlit conversations by the water.",
			tags: []string{"Slow Burn", "Botanical"}, sourceBytes: "harbor",
		},
		{
			name: "Mood:gentle", blurb: "An unknown qualifier remains ordinary text.",
			tags: []string{"Comfort"}, sourceBytes: "gentle",
		},
	}
	for _, entry := range entries {
		metadata := apitest.ExampleMetadata(entry.name)
		metadata["filename"] = entry.name + ".lumitheme"
		metadata["blurb"] = entry.blurb
		metadata["tags"] = entry.tags
		apitest.UploadAndFinish(t, router, session, works, metadata, []byte(entry.sourceBytes))
	}

	cases := []struct {
		query string
		want  []string
	}{
		{query: "MOON", want: []string{"Moon Garden", "Quiet Harbor"}},
		{query: "patient moon", want: []string{"Moon Garden"}},
		{query: "verified.creator", want: []string{"Mood:gentle", "Quiet Harbor", "Moon Garden"}},
		{query: "botanical", want: []string{"Quiet Harbor", "Moon Garden"}},
		{query: "tag:botanical", want: []string{"Quiet Harbor", "Moon Garden"}},
		{query: `tag:"slow burn"`, want: []string{"Quiet Harbor"}},
		{query: `tag:botanical tag:"slow burn"`, want: []string{"Quiet Harbor"}},
		{query: "author:verified.creator patient", want: []string{"Moon Garden"}},
		{query: "author:verified.creator author:verified.creator patient", want: []string{"Moon Garden"}},
		{query: "mood:gentle", want: []string{"Mood:gentle"}},
		{query: "buried-prompt-word", want: nil},
	}
	for _, tc := range cases {
		t.Run(tc.query, func(t *testing.T) {
			response := apitest.Send(t, router, httptest.NewRequest(
				http.MethodGet, "/v1/works?q="+url.QueryEscape(tc.query), nil,
			))
			if response.Code != http.StatusOK {
				t.Fatalf("browse status = %d, want 200: %s", response.Code, response.Body.String())
			}
			var body struct {
				Items []struct {
					Name string `json:"name"`
				} `json:"items"`
			}
			if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
				t.Fatalf("decode browse response: %v", err)
			}
			got := make([]string, len(body.Items))
			for i, item := range body.Items {
				got[i] = item.Name
			}
			if !slices.Equal(got, tc.want) {
				t.Errorf("search %q returned %v, want %v", tc.query, got, tc.want)
			}
		})
	}
}

type browseApp struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

type browseReading struct {
	Names []string
	Apps  []browseApp
}

func readBrowse(t *testing.T, router http.Handler, path string) browseReading {
	t.Helper()
	response := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, path, nil))
	if response.Code != http.StatusOK {
		t.Fatalf("browse %s status = %d: %s", path, response.Code, response.Body.String())
	}
	var body struct {
		Items []struct {
			Name string `json:"name"`
		} `json:"items"`
		Apps []browseApp `json:"apps"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode browse response: %v", err)
	}
	reading := browseReading{Apps: body.Apps}
	for _, item := range body.Items {
		reading.Names = append(reading.Names, item.Name)
	}
	return reading
}

func TestTheAppControlNamesAppsAndMatchesThroughOfferedFormats(t *testing.T) {
	t.Parallel()
	registry := format.NewRegistry()
	for _, module := range character.Modules() {
		if err := registry.Register(module); err != nil {
			t.Fatalf("register %s: %v", module.ID(), err)
		}
	}
	router, session, works := harness.NewVerifiedUploadRouter(t, registry)
	metadata := apitest.ExampleMetadata("Ana")
	metadata["filename"] = "ana.json"
	apitest.UploadAndFinish(t, router, session, works, metadata, []byte(`{
		"spec":"chara_card_v3","spec_version":"3.0",
		"data":{"name":"Ana","description":"Keeps the archive.","first_mes":"Welcome back."}
	}`))

	all := readBrowse(t, router, "/v1/works")
	labels := make([]string, 0, len(all.Apps))
	for _, option := range all.Apps {
		labels = append(labels, option.Label)
	}
	if !slices.Equal(labels, []string{"SillyTavern", "Lumiverse"}) {
		t.Fatalf("the app control offered %v, want the apps Illarin names", labels)
	}

	named := readBrowse(t, router, "/v1/works?app=sillytavern")
	if !slices.Equal(named.Names, []string{"Ana"}) {
		t.Fatalf("SillyTavern returned %v, want Ana", named.Names)
	}
	unknown := readBrowse(t, router, "/v1/works?app=notepad")
	if !slices.Equal(unknown.Names, []string{"Ana"}) {
		t.Fatalf("an app Illarin does not name returned %v, want it ignored", unknown.Names)
	}
}

func TestHidingABlockLeavesThePublishedDownloadAlone(t *testing.T) {
	t.Parallel()
	r, session, works, pool := harness.NewCharacterUploadRouterWithPool(t)
	workID := apitest.UploadedCharacterID(t, r, session, works, apitest.PlainCard)
	apitest.GiveExpressions(t, r, session, workID)
	apitest.PublishCharacter(t, r, session, workID)

	exportedAt := apitest.SummaryComputedAt(t, pool, workID)
	number := apitest.VersionNumber(t, pool, workID)

	page := apitest.FetchStartedWork(t, r, session, workID)
	arrangement := make([]apitest.ArrangedBlock, 0, len(page.Blocks))
	for _, holder := range page.Blocks {
		arrangement = append(arrangement, apitest.ArrangedBlock{
			ID: holder.ID, Hidden: holder.Definition == "expressions", Width: holder.Width,
		})
	}
	if hidden := apitest.ArrangeBlocks(t, r, session, workID, arrangement); hidden.Code != http.StatusOK {
		t.Fatalf("hide the expressions: %d %s", hidden.Code, hidden.Body.String())
	}

	if after := apitest.SummaryComputedAt(t, pool, workID); !after.Equal(exportedAt) {
		t.Error("hiding a block moved the export half of the summary")
	}
	if after := apitest.VersionNumber(t, pool, workID); after != number {
		t.Errorf("version number = %d, want %d after a hide", after, number)
	}

	export, err := download.NewService(works.Pool(), works).OpenExport(
		context.Background(), uuid.MustParse(workID), nil, "chara_card_v3", nil,
	)
	if err != nil {
		t.Fatalf("export a card with a hidden block: %v", err)
	}
	if !apitest.ContainsBytes(export.Body, []byte("happy")) {
		t.Fatal("a hidden block's content did not travel in the download")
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
