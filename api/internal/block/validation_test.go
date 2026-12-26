package block

import (
	"encoding/json"
	"strconv"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestTooManyItemsRefused(t *testing.T) {
	t.Parallel()
	texts := make([]TextItem, MaxCollectionItems+1)
	err := ValidateContentLimits([]Element{{
		ID: uuid.New(), Type: TypeTextSet, Role: RoleGreetings, Content: TextSet{Texts: texts},
	}})
	if err == nil || !strings.Contains(err.Error(), "5001") || !strings.Contains(err.Error(), "5000") {
		t.Fatalf("limit error = %v, want the actual and allowed counts", err)
	}
}

func TestOversizedContentRefused(t *testing.T) {
	t.Parallel()
	text := strings.Repeat("x", MaxPayloadBytes)
	element := Element{
		Type: TypeProse, Role: RoleDescription, Content: Prose{Text: text},
	}
	encoded, err := json.Marshal(element.Content)
	if err != nil {
		t.Fatalf("marshal fixture: %v", err)
	}
	err = ValidateContentLimits([]Element{element})
	if err == nil || !strings.Contains(err.Error(), strconv.Itoa(len(encoded))) ||
		!strings.Contains(err.Error(), strconv.Itoa(MaxPayloadBytes)) {
		t.Fatalf("limit error = %v, want actual %d and limit %d", err, len(encoded), MaxPayloadBytes)
	}
}
