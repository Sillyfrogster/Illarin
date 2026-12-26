package connect

import (
	"testing"

	"github.com/google/uuid"
)

func offered(ids ...string) []SendFormat {
	formats := make([]SendFormat, 0, len(ids))
	for _, id := range ids {
		formats = append(formats, SendFormat{Format: id, Label: id})
	}
	return formats
}

func TestAppsFirstFormatWins(t *testing.T) {
	t.Parallel()
	chosen, label, found := chooseFormat(
		[]string{"card_v3", "card_v2"}, offered("card_v2", "card_v3"), false,
	)

	if !found || chosen != "card_v3" || label != "card_v3" {
		t.Fatalf("chooseFormat = %q, %q, %t, want card_v3", chosen, label, found)
	}
}

func TestNewWaitReplacesOldOne(t *testing.T) {
	t.Parallel()
	waiting := newHub(1)
	appID := uuid.New()
	first, admitted := waiting.hold(appID)
	if !admitted {
		t.Fatal("the first wait was refused")
	}
	second, admitted := waiting.hold(appID)
	if !admitted {
		t.Fatal("the same app was refused its own place back")
	}
	if _, admitted := waiting.hold(uuid.New()); admitted {
		t.Fatal("a second app was admitted past the limit")
	}

	select {
	case <-first.superseded:
	default:
		t.Fatal("the first wait was left hanging")
	}
	select {
	case <-second.superseded:
		t.Fatal("the second wait was ended too")
	default:
	}

	waiting.release(appID, first)
	waiting.signal(appID)
	select {
	case <-second.work:
	default:
		t.Fatal("releasing the old wait cost the new one its wake-up")
	}
}
