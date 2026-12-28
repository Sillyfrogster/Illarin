package upload

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	packformat "github.com/Sillyfrogster/Illarin/api/internal/format/pack"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
)

func TestReplacementWaitsForAccept(t *testing.T) {
	t.Parallel()
	parsed := format.Parsed{
		Type: "character", Format: "replacing",
		Header: format.Header{Name: "Wren"},
		Parts: []part.Part{{
			Type: part.TypeProse, Role: part.RoleDescription, Content: part.Prose{Text: "Before"},
		}, {
			Type: part.TypeTextSet, Role: part.RoleGreetings,
			Content: part.TextSet{Texts: []part.TextItem{{ID: part.NewItemID(), Text: "Hello"}}},
		}},
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "preview.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	publishImported(t, svc, owner, created)

	parsed.Parts[0].Content = part.Prose{Text: "After"}
	candidate := currentCandidate(t, svc, created.ID)
	preview := stageReplacementFile(t, svc, owner, created.ID)
	if preview.Status != UploadPreview || preview.Preview == nil {
		t.Fatalf("preview = %+v", preview)
	}
	public, err := works(svc).Detail(context.Background(), created.ID, nil, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	if text := proseIn(t, public.Parts, part.RoleDescription); text != "Before" {
		t.Fatalf("published description = %q, want Before", text)
	}
	accepted, err := svc.AcceptReplacement(context.Background(), owner, created.ID, preview.ID, candidate, nil, false)
	if err != nil {
		t.Fatal(err)
	}
	if accepted.Status != UploadSuccess {
		t.Fatalf("accepted replacement = %+v", accepted)
	}
	working, err := works(svc).DraftedChanges(context.Background(), created.ID, &owner, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	if text := proseIn(t, working.Parts, part.RoleDescription); text != "After" {
		t.Fatalf("working description = %q, want After", text)
	}
}

func TestReplacementKeepsGreetingIDs(t *testing.T) {
	t.Parallel()
	greetings := func(texts ...string) []part.Part {
		items := make([]part.TextItem, len(texts))
		for index, text := range texts {
			items[index] = part.TextItem{ID: part.NewItemID(), Text: text}
		}
		return []part.Part{{Type: part.TypeTextSet, Role: part.RoleGreetings, Content: part.TextSet{Texts: items}}}
	}
	parsed := format.Parsed{
		Type: "character", Format: "replacing", Header: format.Header{Name: "Wren"},
		Parts: greetings("The door opens.", "Rain hits the old window.", "She waves."),
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "greeting.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	held := func() map[string]string {
		working, err := works(svc).DraftedChanges(context.Background(), created.ID, &owner, work.NSFWShown)
		if err != nil {
			t.Fatal(err)
		}
		ids := map[string]string{}
		for _, element := range working.Parts {
			if set, ok := element.Content.(part.TextSet); ok && element.Role == part.RoleGreetings {
				for _, item := range set.Texts {
					ids[item.Text] = item.ID.String()
				}
			}
		}
		return ids
	}
	before := held()

	parsed.Parts = greetings("A brand new start.", "She waves.", "Rain hits the old, cracked window.", "The door opens.")
	preview := stageReplacementFile(t, svc, owner, created.ID)
	if _, err := svc.AcceptReplacement(context.Background(), owner, created.ID, preview.ID, currentCandidate(t, svc, created.ID), nil, false); err != nil {
		t.Fatal(err)
	}
	after := held()
	for was, is := range map[string]string{
		"The door opens.": "The door opens.", "She waves.": "She waves.",
		"Rain hits the old window.": "Rain hits the old, cracked window.",
	} {
		if before[was] == "" || before[was] != after[is] {
			t.Errorf("%q had id %q and now %q", is, before[was], after[is])
		}
	}
	for text, id := range before {
		if id == after["A brand new start."] {
			t.Errorf("the new greeting took the id of %q", text)
		}
	}
}

func TestReplacementLeavesScriptIDsAlone(t *testing.T) {
	t.Parallel()
	pack := func(script string) []byte {
		return []byte(`{"packName":"Night shift","lumiaItems":[{"lumiaName":"Selene"}],"loomItems":[],"regexScripts":[` + script + `]}`)
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, packformat.Modules()[0]))
	owner := originalFileOwner(t, svc, "script.owner")
	created := uploadOne(t, svc, owner, "pack.json", pack(`{"id":"1","name":"Ink","findRegex":"x"}`))
	replacement, err := svc.AcceptOriginalFile(t.Context(), OriginalFileInput{
		OwnerID: owner, WorkID: created.ID, Filename: "pack.json",
		File: bytes.NewReader(pack(`{"id":"2","name":"Ink","findRegex":"x{2,4}"}`)),
	}, currentCandidate(t, svc, created.ID))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.ProcessNextUpload(t.Context()); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.AcceptReplacement(t.Context(), owner, created.ID, replacement.ID, currentCandidate(t, svc, created.ID), nil, false); err != nil {
		t.Fatal(err)
	}
	working, err := works(svc).DraftedChanges(t.Context(), created.ID, &owner, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	list, _ := working.Parts[0].Content.(part.RecordList)
	if len(list.Scripts) != 1 || !strings.Contains(string(list.Scripts[0]), "x{2,4}") {
		t.Errorf("scripts = %s, want the new file's", list.Scripts)
	}
}

func TestStaleReplacementRefused(t *testing.T) {
	t.Parallel()
	parsed := format.Parsed{
		Type: "character", Format: "replacing", Header: format.Header{Name: "Wren"},
		Parts: []part.Part{{Type: part.TypeProse, Role: part.RoleDescription, Content: part.Prose{Text: "Before"}}},
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "stale.preview.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	candidate := currentCandidate(t, svc, created.ID)
	operation := stageReplacementFile(t, svc, owner, created.ID)
	nsfw := false
	if err := works(svc).SetDetails(context.Background(), page.Details{
		OwnerID: owner, WorkID: created.ID, Name: "Newer", IsNSFW: &nsfw,
	}, currentCandidate(t, svc, created.ID)); err != nil {
		t.Fatal(err)
	}
	_, err := svc.AcceptReplacement(context.Background(), owner, created.ID, operation.ID, candidate, nil, false)
	var conflict *work.VersionConflict
	if !errors.As(err, &conflict) {
		t.Fatalf("stale acceptance = %v, want version conflict", err)
	}
}

func TestLostContentNeedsChoice(t *testing.T) {
	t.Parallel()
	parsed := format.Parsed{
		Type: "character", Format: "replacing", Header: format.Header{Name: "Wren"},
		Parts: []part.Part{
			{Type: part.TypeProse, Role: part.RoleDescription, Content: part.Prose{Text: "Before"}},
			{Type: part.TypeProse, Role: part.RolePersonality, Content: part.Prose{Text: "Patient"}},
		},
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "unrepresentable.preview.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	parsed.Parts = parsed.Parts[:1]
	candidate := currentCandidate(t, svc, created.ID)
	preview := stageReplacementFile(t, svc, owner, created.ID)
	if !slices.Contains(preview.Preview.Unrepresentable, string(part.RolePersonality)) {
		t.Fatalf("unrepresentable content = %+v", preview.Preview)
	}
	if _, err := svc.AcceptReplacement(context.Background(), owner, created.ID, preview.ID, candidate, nil, false); !errors.Is(err, ErrReplacementDecision) {
		t.Fatalf("accept without a decision = %v", err)
	}
	decisions := make(map[string]string, len(preview.Preview.Unrepresentable))
	for _, role := range preview.Preview.Unrepresentable {
		decisions[role] = "keep"
	}
	if _, err := svc.AcceptReplacement(context.Background(), owner, created.ID, preview.ID, currentCandidate(t, svc, created.ID), decisions, false); err != nil {
		t.Fatal(err)
	}
	working, err := works(svc).DraftedChanges(context.Background(), created.ID, &owner, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	if text := proseIn(t, working.Parts, part.RolePersonality); text != "Patient" {
		t.Fatalf("the kept personality reads %q", text)
	}
}

func TestCancelledReplacementDoesNothing(t *testing.T) {
	t.Parallel()
	parsed := format.Parsed{
		Type: "character", Format: "replacing", Header: format.Header{Name: "Wren"},
		Parts: []part.Part{{Type: part.TypeProse, Role: part.RoleDescription, Content: part.Prose{Text: "Before"}}},
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "cancel.preview.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	parsed.Parts[0].Content = part.Prose{Text: "After"}
	operation := stageReplacementFile(t, svc, owner, created.ID)
	if err := svc.CancelReplacement(context.Background(), owner, created.ID, operation.ID); err != nil {
		t.Fatal(err)
	}
	cancelled, err := svc.GetUpload(context.Background(), owner, operation.ID)
	if err != nil || cancelled.Status != UploadCancelled {
		t.Fatalf("cancelled operation = %+v, error = %v", cancelled, err)
	}
	working, err := works(svc).DraftedChanges(context.Background(), created.ID, &owner, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	if text := proseIn(t, working.Parts, part.RoleDescription); text != "Before" {
		t.Fatalf("working description after cancellation = %q, want Before", text)
	}
}

func TestReplacementKeepsPictureNames(t *testing.T) {
	t.Parallel()
	city, hall := part.NewItemID(), part.NewItemID()
	gallery := func(images ...part.ImageItem) []part.Part {
		return []part.Part{{Type: part.TypeImageSet, Role: part.RoleGallery, Content: part.ImageSet{Images: images}}}
	}
	existing := gallery(
		part.ImageItem{ID: part.NewItemID(), MediaID: city, Name: "The city", OmitFromDownloads: true},
		part.ImageItem{ID: part.NewItemID(), MediaID: hall, Name: "The hall"},
	)
	arriving := gallery(
		part.ImageItem{ID: part.NewItemID(), MediaID: hall, Name: "The great hall"},
		part.ImageItem{ID: part.NewItemID(), MediaID: city},
	)
	keepPictureDetails(existing, arriving)

	got := arriving[0].Content.(part.ImageSet).Images
	if got[0].Name != "The great hall" || got[1].Name != "The city" || !got[1].OmitFromDownloads {
		t.Fatalf("pictures after a new file = %+v", got)
	}
}
