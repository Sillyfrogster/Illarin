package format

import (
	"context"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

type writerModule struct {
	declaration Declaration
}

func (m writerModule) ID() string               { return m.declaration.ID }
func (m writerModule) Declaration() Declaration { return m.declaration }
func (writerModule) Write(context.Context, ExportWork) (MainFile, error) {
	return MainFile{}, nil
}

func writerDeclaration(id string, grades map[part.Role]SupportGrade) Declaration {
	roles := make(map[part.Role]DirectionalRoleSupport, len(grades))
	for role, grade := range grades {
		roles[role] = DirectionalRoleSupport{
			Read:  RoleSupport{Grade: SupportNone},
			Write: RoleSupport{Grade: grade},
		}
	}
	return Declaration{
		ID: id, Label: id, Type: "character", Direction: Direction{Write: true},
		Roles:                 roles,
		Limits:                ContentLimits{PayloadBytes: 1024, CollectionItems: 100, ItemBytes: 100},
		ConsumedKeys:          []string{"payload"},
		Preservation:          PreservationDeclaration{Body: "card"},
		TestedOriginalFormats: []string{id, OriginalFormatIllarin},
	}
}

func registryOf(t *testing.T, declarations ...Declaration) *Registry {
	t.Helper()
	registry := NewRegistry()
	for _, declaration := range declarations {
		if err := registry.Register(writerModule{declaration: declaration}); err != nil {
			t.Fatalf("register %s: %v", declaration.ID, err)
		}
	}
	return registry
}

func fullCharacterGrades() map[part.Role]SupportGrade {
	grades := make(map[part.Role]SupportGrade)
	for _, role := range part.Roles() {
		grades[role] = SupportFull
	}
	return grades
}

func described(role part.Role, body string) part.Part {
	return part.Part{
		ID: uuid.New(), Type: part.TypeProse, Role: role, Content: part.Prose{Text: body},
	}
}

func writtenGreetings(texts ...string) part.Part {
	items := make([]part.TextItem, 0, len(texts))
	for _, body := range texts {
		items = append(items, part.TextItem{ID: uuid.New(), Text: body})
	}
	return part.Part{
		ID: uuid.New(), Type: part.TypeTextSet, Role: part.RoleGreetings,
		Content: part.TextSet{Texts: items},
	}
}

func filledCharacter(extra ...part.Part) []part.Part {
	return append([]part.Part{
		described(part.RoleDescription, "Keeps the archive."),
		writtenGreetings("Hello"),
	}, extra...)
}

func formatNamed(offered []Offered, id string) (Offered, bool) {
	for _, one := range offered {
		if one.Format == id {
			return one, true
		}
	}
	return Offered{}, false
}

func TestFormatMustKeepRequiredParts(t *testing.T) {
	t.Parallel()
	grades := fullCharacterGrades()
	grades[part.RoleGreetings] = SupportNone
	registry := registryOf(t,
		writerDeclaration("chara_card_v2", grades),
		writerDeclaration("chara_card_v3", fullCharacterGrades()),
	)
	offered := registry.OfferedFormats(CapabilitySubject{
		Type: "character", Parts: filledCharacter(),
	})
	if _, found := formatNamed(offered, "chara_card_v2"); found {
		t.Error("a format that drops every greeting was offered")
	}
	if _, found := formatNamed(offered, "chara_card_v3"); !found {
		t.Error("the format that carries the greetings was not offered")
	}
}

func TestLossShownOnlyWhenReal(t *testing.T) {
	t.Parallel()
	grades := fullCharacterGrades()
	declaration := writerDeclaration("chara_card_v2", grades)
	declaration.Roles[part.RoleGreetings] = DirectionalRoleSupport{
		Read: RoleSupport{Grade: SupportNone},
		Write: RoleSupport{
			Grade: SupportPartial,
			Condition: &ContentCondition{
				Description: "a name written on a greeting",
				Matches: func(content part.Content) bool {
					set, ok := content.(part.TextSet)
					if !ok {
						return false
					}
					return slices.ContainsFunc(set.Texts, func(item part.TextItem) bool {
						return item.Name != ""
					})
				},
			},
		},
	}
	registry := registryOf(t, declaration)

	plain := registry.OfferedFormats(CapabilitySubject{
		Type: "character", Parts: filledCharacter(),
	})
	if losses := plain[0].Losses(); len(losses) != 0 {
		t.Errorf("losses = %+v, want none where the condition does not hold", losses)
	}

	named := writtenGreetings("Hello")
	set := named.Content.(part.TextSet)
	set.Texts[0].Name = "First meeting"
	named.Content = set
	withName := registry.OfferedFormats(CapabilitySubject{
		Type: "character",
		Parts: []part.Part{
			described(part.RoleDescription, "Keeps the archive."), named,
		},
	})
	losses := withName[0].Losses()
	if len(losses) != 1 || losses[0].Verdict != Reduced ||
		!strings.Contains(losses[0].Reason, "a name written on a greeting") {
		t.Fatalf("losses = %+v, want one reduced verdict naming what went", losses)
	}
	if losses[0].Sample.Count != 1 || len(losses[0].Sample.Texts) != 1 {
		t.Errorf("sample = %+v, want a glance at what is at stake", losses[0].Sample)
	}
}

func TestPreservedDataStaysInItsFamily(t *testing.T) {
	t.Parallel()
	card := writerDeclaration("chara_card_v3", fullCharacterGrades())
	card.Preservation = PreservationDeclaration{Body: "card", Container: []string{"extensions"}}
	sibling := writerDeclaration("charx", fullCharacterGrades())
	sibling.Preservation = card.Preservation
	stranger := writerDeclaration("theme_lumiverse", fullCharacterGrades())
	stranger.Preservation = PreservationDeclaration{Body: "bundle"}

	registry := registryOf(t, card, sibling, stranger)

	if !registry.TravelsWithOriginalFormat(card.ID, sibling) {
		t.Error("preserved data did not travel to its own family")
	}
	if registry.TravelsWithOriginalFormat(card.ID, stranger) {
		t.Error("preserved data reached another family")
	}
}

func TestRetiredFormatKeepsItsData(t *testing.T) {
	t.Parallel()
	keeper := writerDeclaration("lorebook_lumiverse", fullCharacterGrades())
	keeper.Preservation = PreservationDeclaration{Body: "lorebook"}
	keeper.PreservesOriginalFormats = []string{"retired"}
	keeper.TestedOriginalFormats = append(keeper.TestedOriginalFormats, "retired")
	other := writerDeclaration("theme_lumiverse", fullCharacterGrades())
	other.Preservation = PreservationDeclaration{Body: "bundle"}
	registry := registryOf(t, keeper, other)

	if !registry.TravelsWithOriginalFormat("retired", keeper) {
		t.Error("preserved data from a retired original format did not reach the format that keeps it")
	}
	if registry.TravelsWithOriginalFormat("retired", other) {
		t.Error("preserved data from a retired original format reached a format that does not keep it")
	}
}
