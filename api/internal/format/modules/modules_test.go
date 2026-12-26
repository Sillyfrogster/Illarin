package modules

import (
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

func TestAppsGetExpressionsAsCharX(t *testing.T) {
	t.Parallel()
	registry, err := Registry()
	if err != nil {
		t.Fatal(err)
	}
	offered := registry.OfferedFormats(format.CapabilitySubject{Type: "character", Parts: []part.Part{
		{ID: uuid.New(), Type: part.TypeTextSet, Role: part.RoleGreetings, Content: part.TextSet{
			Texts: []part.TextItem{{ID: uuid.New(), Text: "Hello"}},
		}},
		{ID: uuid.New(), Type: part.TypeImageSet, Role: part.RoleExpressions, Content: part.ImageSet{
			Images: []part.ImageItem{{ID: uuid.New(), MediaID: uuid.New(), Name: "joy"}},
		}},
	}})
	want := map[string]string{"sillytavern": "charx", "lumiverse": "charx"}
	for _, picked := range format.AppFormats(offered, registry) {
		if wanted, checked := want[picked.ID]; checked && picked.Format != wanted {
			t.Errorf("%s gets %s, want %s", picked.ID, picked.Format, wanted)
		}
	}
}
