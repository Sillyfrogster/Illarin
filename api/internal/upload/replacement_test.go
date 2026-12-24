package upload

import (
	"bytes"
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
)

func TestReplacementPreviewLeavesThePublishedWorkAloneUntilAccepted(t *testing.T) {
	t.Parallel()
	parsed := format.Parsed{
		Type: "character", Format: "replacing",
		Header: format.Header{Name: "Wren"},
		Elements: []block.Element{{
			Type: block.TypeProse, Role: block.RoleDescription, Content: block.Prose{Text: "Before"},
		}, {
			Type: block.TypeTextSet, Role: block.RoleGreetings,
			Content: block.TextSet{Texts: []block.TextItem{{ID: block.NewItemID(), Text: "Hello"}}},
		}},
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "preview.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	publishImported(t, svc, owner, created)

	parsed.Elements[0].Content = block.Prose{Text: "After"}
	candidate := currentCandidate(t, svc, created.ID)
	operation, err := svc.AcceptOriginalFile(context.Background(), OriginalFileInput{
		OwnerID: owner, WorkID: created.ID, Filename: "wren.json",
		File: bytes.NewBufferString(`{"payload":true,"replacement":true}`),
	}, candidate)
	if err != nil {
		t.Fatal(err)
	}
	if processed, err := svc.ProcessNextUpload(context.Background()); err != nil || !processed {
		t.Fatalf("ProcessNextUpload = %v, %v", processed, err)
	}
	preview, err := svc.GetUpload(context.Background(), owner, operation.ID)
	if err != nil {
		t.Fatal(err)
	}
	if preview.Status != UploadPreview || preview.Preview == nil {
		t.Fatalf("preview = %+v", preview)
	}
	public, err := works(svc).Detail(context.Background(), created.ID, nil, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	if text := blockFor(t, public.Blocks, block.CharacterCore).Elements[0].Content.(block.Prose).Text; text != "Before" {
		t.Fatalf("published description = %q, want Before", text)
	}
	accepted, err := svc.AcceptReplacement(context.Background(), owner, created.ID, operation.ID, candidate, nil, false)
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
	if text := blockFor(t, working.Blocks, block.CharacterCore).Elements[0].Content.(block.Prose).Text; text != "After" {
		t.Fatalf("working description = %q, want After", text)
	}
}

func TestReplacementPreviewRefusesAStaleAcceptance(t *testing.T) {
	t.Parallel()
	parsed := format.Parsed{
		Type: "character", Format: "replacing", Header: format.Header{Name: "Wren"},
		Elements: []block.Element{{Type: block.TypeProse, Role: block.RoleDescription, Content: block.Prose{Text: "Before"}}},
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "stale.preview.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	candidate := currentCandidate(t, svc, created.ID)
	operation, err := svc.AcceptOriginalFile(context.Background(), OriginalFileInput{
		OwnerID: owner, WorkID: created.ID, Filename: "wren.json", File: bytes.NewBufferString(`{"payload":true}`),
	}, candidate)
	if err != nil {
		t.Fatal(err)
	}
	if processed, err := svc.ProcessNextUpload(context.Background()); err != nil || !processed {
		t.Fatalf("ProcessNextUpload = %v, %v", processed, err)
	}
	nsfw := false
	if err := works(svc).SetDetails(context.Background(), page.Details{
		OwnerID: owner, WorkID: created.ID, Name: "Newer", IsNSFW: &nsfw,
	}, currentCandidate(t, svc, created.ID)); err != nil {
		t.Fatal(err)
	}
	_, err = svc.AcceptReplacement(context.Background(), owner, created.ID, operation.ID, candidate, nil, false)
	var conflict *work.VersionConflict
	if !errors.As(err, &conflict) {
		t.Fatalf("stale acceptance = %v, want version conflict", err)
	}
}

func TestReplacementPreviewRequiresAChoiceForUnrepresentableContent(t *testing.T) {
	t.Parallel()
	parsed := format.Parsed{
		Type: "character", Format: "replacing", Header: format.Header{Name: "Wren"},
		Elements: []block.Element{
			{Type: block.TypeProse, Role: block.RoleDescription, Content: block.Prose{Text: "Before"}},
			{Type: block.TypeProse, Role: block.RolePersonality, Content: block.Prose{Text: "Patient"}},
		},
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "unrepresentable.preview.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	parsed.Elements = parsed.Elements[:1]
	candidate := currentCandidate(t, svc, created.ID)
	operation, err := svc.AcceptOriginalFile(context.Background(), OriginalFileInput{
		OwnerID: owner, WorkID: created.ID, Filename: "wren.json", File: bytes.NewBufferString(`{"payload":true,"replacement":true}`),
	}, candidate)
	if err != nil {
		t.Fatal(err)
	}
	if processed, err := svc.ProcessNextUpload(context.Background()); err != nil || !processed {
		t.Fatalf("ProcessNextUpload = %v, %v", processed, err)
	}
	preview, err := svc.GetUpload(context.Background(), owner, operation.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(preview.Preview.Unrepresentable, string(block.RolePersonality)) {
		t.Fatalf("unrepresentable content = %+v", preview.Preview)
	}
	if _, err := svc.AcceptReplacement(context.Background(), owner, created.ID, operation.ID, candidate, nil, false); !errors.Is(err, ErrReplacementDecision) {
		t.Fatalf("accept without a decision = %v", err)
	}
	decisions := make(map[string]string, len(preview.Preview.Unrepresentable))
	for _, role := range preview.Preview.Unrepresentable {
		decisions[role] = "keep"
	}
	if _, err := svc.AcceptReplacement(context.Background(), owner, created.ID, operation.ID, currentCandidate(t, svc, created.ID), decisions, false); err != nil {
		t.Fatal(err)
	}
	working, err := works(svc).DraftedChanges(context.Background(), created.ID, &owner, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	if !hasRole(blockFor(t, working.Blocks, block.CharacterCore).Elements, block.RolePersonality) {
		t.Fatal("kept personality disappeared from the candidate")
	}
}

func hasRole(elements []block.Element, role block.Role) bool {
	for _, element := range elements {
		if element.Role == role {
			return true
		}
	}
	return false
}

func TestCancellingAReplacementPreviewLeavesTheCandidateAlone(t *testing.T) {
	t.Parallel()
	parsed := format.Parsed{
		Type: "character", Format: "replacing", Header: format.Header{Name: "Wren"},
		Elements: []block.Element{{Type: block.TypeProse, Role: block.RoleDescription, Content: block.Prose{Text: "Before"}}},
	}
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, replacingModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "cancel.preview.owner")
	created := uploadOne(t, svc, owner, "wren.json", []byte(`{"payload":true}`))
	parsed.Elements[0].Content = block.Prose{Text: "After"}
	candidate := currentCandidate(t, svc, created.ID)
	operation, err := svc.AcceptOriginalFile(context.Background(), OriginalFileInput{
		OwnerID: owner, WorkID: created.ID, Filename: "wren.json", File: bytes.NewBufferString(`{"payload":true,"replacement":true}`),
	}, candidate)
	if err != nil {
		t.Fatal(err)
	}
	if processed, err := svc.ProcessNextUpload(context.Background()); err != nil || !processed {
		t.Fatalf("ProcessNextUpload = %v, %v", processed, err)
	}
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
	if text := blockFor(t, working.Blocks, block.CharacterCore).Elements[0].Content.(block.Prose).Text; text != "Before" {
		t.Fatalf("working description after cancellation = %q, want Before", text)
	}
}
