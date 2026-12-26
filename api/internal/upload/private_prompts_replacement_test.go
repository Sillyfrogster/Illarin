package upload

import (
	"bytes"
	"context"
	"encoding/json"
	"slices"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

type privatePromptModule struct {
	matchesFirstPayload
	parsed *format.Parsed
}

func (privatePromptModule) ID() string { return "preset_lumiverse" }

func (privatePromptModule) Declaration() format.Declaration {
	declaration := testReaderDeclaration("preset_lumiverse", "preset")
	declaration.KeepsPrivatePrompts = true
	declaration.Label = "Private prompt format"
	declaration.Direction.Write = true
	declaration.Header = []format.HeaderField{format.HeaderName}
	declaration.TestedOriginalFormats = append(declaration.TestedOriginalFormats, format.OriginalFormatIllarin)
	declaration.Roles = map[part.Role]format.DirectionalRoleSupport{
		part.RolePromptFragments: {
			Read:  format.RoleSupport{Grade: format.SupportFull},
			Write: format.RoleSupport{Grade: format.SupportFull},
		},
	}
	declaration.Preservation = format.PreservationDeclaration{Body: "private_prompts", Container: []string{privatePromptNamespace}}
	return declaration
}

func (module privatePromptModule) Parse(context.Context, format.Inspection, format.Match) (format.Parsed, error) {
	return *module.parsed, nil
}

func (privatePromptModule) Write(context.Context, format.ExportWork) (format.MainFile, error) {
	return format.MainFile{MediaType: "text/plain", Extension: ".txt"}, nil
}

const privatePromptNamespace = "private_prompt_block"

func privatePromptRemainder(fragmentID uuid.UUID, sourceID string) format.Remainder {
	payload, err := json.Marshal(map[string]string{"id": sourceID})
	if err != nil {
		panic(err)
	}
	return format.Remainder{
		Owner: format.OwnerItem, OwnerID: fragmentID,
		Namespace: privatePromptNamespace, Payload: payload,
	}
}

func promptListParsed(fragment part.PromptFragment, sourceID string) format.Parsed {
	return format.Parsed{
		Type: "preset", Format: "preset_lumiverse", Header: format.Header{Name: "Sample preset"},
		Parts: []part.Part{{
			Type: part.TypePromptList, Role: part.RolePromptFragments,
			Content: part.PromptList{Fragments: []part.PromptFragment{fragment}},
		}},
		Remainder: []format.Remainder{privatePromptRemainder(fragment.ID, sourceID)},
	}
}

func TestMissingPromptTextIsNamed(t *testing.T) {
	t.Parallel()
	parsed := promptListParsed(part.PromptFragment{
		ID: part.NewItemID(), Name: "Setup", Text: "Present", Enabled: true,
	}, "setup")
	svc, _ := newTestServiceWithRegistry(t, registryWithModule(t, privatePromptModule{parsed: &parsed}))
	owner := originalFileOwner(t, svc, "unfillable.owner")
	created := uploadOne(t, svc, owner, "loom.json", []byte(`{"payload":true}`))
	publishImported(t, svc, owner, created)

	arriving := part.NewItemID()
	replacement := promptListParsed(part.PromptFragment{
		ID: arriving, Name: "Late addition", Private: true, Enabled: true,
	}, "late")
	replacement.PrivatePrompts = []format.PrivatePrompt{{
		FragmentID: arriving, SourceKey: "late", ReuseExisting: true,
	}}
	parsed = replacement

	operation := stageReplacementFile(t, svc, owner, created.ID)
	if operation.Status != UploadPreview || operation.Preview == nil {
		t.Fatalf("staged = %+v, want a replacement preview", operation)
	}
	if !slices.Equal(operation.Preview.MissingWording, []string{"Late addition"}) {
		t.Fatalf("missing wording = %+v", operation.Preview.MissingWording)
	}
	if _, err := svc.AcceptReplacement(context.Background(), owner, created.ID, operation.ID,
		currentCandidate(t, svc, created.ID), nil, false); err != nil {
		t.Fatalf("AcceptReplacement: %v", err)
	}

	working, err := works(svc).DraftedChanges(context.Background(), created.ID, &owner, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	fragment := onlyFragment(t, working.Parts)
	if !fragment.Private || fragment.Text != "" {
		t.Fatalf("fragment = %+v, want a private prompt awaiting its wording", fragment)
	}
}

func stageReplacementFile(t *testing.T, svc *Service, owner, workID uuid.UUID) Operation {
	t.Helper()
	operation, err := svc.AcceptOriginalFile(context.Background(), OriginalFileInput{
		OwnerID: owner, WorkID: workID, Filename: "loom.json",
		File: bytes.NewBufferString(`{"payload":true,"replacement":true}`),
	}, currentCandidate(t, svc, workID))
	if err != nil {
		t.Fatalf("AcceptOriginalFile: %v", err)
	}
	if processed, err := svc.ProcessNextUpload(context.Background()); err != nil || !processed {
		t.Fatalf("ProcessNextUpload = %v, %v", processed, err)
	}
	staged, err := svc.GetUpload(context.Background(), owner, operation.ID)
	if err != nil {
		t.Fatal(err)
	}
	return staged
}

func onlyFragment(t *testing.T, parts []part.Part) part.PromptFragment {
	t.Helper()
	for _, element := range parts {
		list, ok := element.Content.(part.PromptList)
		if ok && len(list.Fragments) == 1 {
			return list.Fragments[0]
		}
	}
	t.Fatalf("no prompt fragment in %+v", parts)
	return part.PromptFragment{}
}
