package version_test

import (
	"context"
	"errors"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/version"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

func TestComparisonNeedsAccessRulesAndExplainsAVersionItCannotOpen(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	ctx := context.Background()
	owner, id := apitest.PublishedWork(t, svc, "gated.owner")
	apitest.SaveDescription(t, svc, owner, id, "Second description")
	publishUpdate(t, svc, owner, id, "Rewrote the description")

	if _, err := version.NewService(svc.Pool(), svc).Compare(ctx, version.ComparisonRequest{WorkID: id}); !errors.Is(err, version.ErrAccessRequired) {
		t.Fatalf("comparison ran without access rules: %v", err)
	}
	takenDown, err := version.NewService(svc.Pool(), svc).Compare(ctx, version.ComparisonRequest{WorkID: id, Access: func(version work.Version) string {
		if version.Number == 1 {
			return "That version was withdrawn."
		}
		return ""
	}})
	if err != nil {
		t.Fatal(err)
	}
	if takenDown.Unavailable != "That version was withdrawn." || len(takenDown.Groups) != 0 {
		t.Fatalf("taken down comparison = %+v", takenDown)
	}
}

func publishUpdate(t *testing.T, svc *work.Service, owner, id uuid.UUID, summary string) {
	t.Helper()
	if _, _, err := version.NewService(svc.Pool(), svc).PublishVersion(context.Background(), version.PublishRequest{
		OwnerID: owner, WorkID: id, Summary: summary,
	}, apitest.CurrentCandidate(t, svc, id)); err != nil {
		t.Fatalf("publish the update: %v", err)
	}
}
