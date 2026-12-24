package format

import (
	"context"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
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

func writerDeclaration(id string, grades map[block.Role]SupportGrade) Declaration {
	roles := make(map[block.Role]DirectionalRoleSupport, len(grades))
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

func fullCharacterGrades() map[block.Role]SupportGrade {
	grades := make(map[block.Role]SupportGrade)
	for _, role := range block.Roles() {
		grades[role] = SupportFull
	}
	return grades
}

func described(role block.Role, body string) block.Element {
	return block.Element{
		ID: uuid.New(), Type: block.TypeProse, Role: role, Content: block.Prose{Text: body},
	}
}

func writtenGreetings(texts ...string) block.Element {
	items := make([]block.TextItem, 0, len(texts))
	for _, body := range texts {
		items = append(items, block.TextItem{ID: uuid.New(), Text: body})
	}
	return block.Element{
		ID: uuid.New(), Type: block.TypeTextSet, Role: block.RoleGreetings,
		Content: block.TextSet{Texts: items},
	}
}

func filledCharacter(extra ...block.Element) []block.Element {
	return append([]block.Element{
		described(block.RoleDescription, "Keeps the archive."),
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

func TestAFormatThatDropsARequiredRoleIsNotOffered(t *testing.T) {
	t.Parallel()
	grades := fullCharacterGrades()
	grades[block.RoleGreetings] = SupportNone
	registry := registryOf(t,
		writerDeclaration("chara_card_v2", grades),
		writerDeclaration("chara_card_v3", fullCharacterGrades()),
	)
	offered := registry.OfferedFormats(CapabilitySubject{
		Type: "character", Elements: filledCharacter(),
	})
	if _, found := formatNamed(offered, "chara_card_v2"); found {
		t.Error("a format that drops every greeting was offered")
	}
	if _, found := formatNamed(offered, "chara_card_v3"); !found {
		t.Error("the format that carries the greetings was not offered")
	}
}

func TestAPartialGradeFiresOnlyWhereItsConditionHolds(t *testing.T) {
	t.Parallel()
	grades := fullCharacterGrades()
	declaration := writerDeclaration("chara_card_v2", grades)
	declaration.Roles[block.RoleGreetings] = DirectionalRoleSupport{
		Read: RoleSupport{Grade: SupportNone},
		Write: RoleSupport{
			Grade: SupportPartial,
			Condition: &ContentCondition{
				Description: "a name written on a greeting",
				Matches: func(content block.Content) bool {
					set, ok := content.(block.TextSet)
					if !ok {
						return false
					}
					return slices.ContainsFunc(set.Texts, func(item block.TextItem) bool {
						return item.Name != ""
					})
				},
			},
		},
	}
	registry := registryOf(t, declaration)

	plain := registry.OfferedFormats(CapabilitySubject{
		Type: "character", Elements: filledCharacter(),
	})
	if losses := plain[0].Losses(); len(losses) != 0 {
		t.Errorf("losses = %+v, want none where the condition does not hold", losses)
	}

	named := writtenGreetings("Hello")
	set := named.Content.(block.TextSet)
	set.Texts[0].Name = "First meeting"
	named.Content = set
	withName := registry.OfferedFormats(CapabilitySubject{
		Type: "character",
		Elements: []block.Element{
			described(block.RoleDescription, "Keeps the archive."), named,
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

func TestPreservedDataTravelsByOriginMatchAlone(t *testing.T) {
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

func TestPreservedDataFromARetiredOriginTravelsWhereTheFormatKeepsIt(t *testing.T) {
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
