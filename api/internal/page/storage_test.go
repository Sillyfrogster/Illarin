package page_test

import (
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

func TestStorageAddsUpAcrossWorks(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	settings := work.DefaultUploadSettings()
	settings.AccountStorageCapBytes = 1000
	svc = work.NewServiceWithUploadSettings(pool, svc.Registry(), svc.Store(), settings)
	pages := apitest.Pages(svc)
	owner, other := apitest.Owner(t, svc, "space.maker"), apitest.Owner(t, svc, "other.maker")

	shared := make([]byte, 100)
	apitest.UploadOne(t, svc, owner, "one.bin", shared)
	apitest.UploadOne(t, svc, owner, "same.bin", shared)
	deleted := apitest.UploadOne(t, svc, owner, "two.bin", make([]byte, 250))
	apitest.UploadOne(t, svc, other, "theirs.bin", make([]byte, 400))
	if err := pages.Delete(t.Context(), owner, deleted.ID); err != nil {
		t.Fatal(err)
	}

	got, err := pages.AccountStorage(t.Context(), owner, work.NSFWShown)
	if err != nil {
		t.Fatal(err)
	}
	left, err := svc.StorageLeft(t.Context(), owner)
	if err != nil {
		t.Fatal(err)
	}
	if got.UsedBytes != 350 || got.LimitBytes == nil || *got.LimitBytes-got.UsedBytes != left {
		t.Errorf("used %d of %v with %d left, want 350 of 1000", got.UsedBytes, got.LimitBytes, left)
	}
	sizes := map[uuid.UUID]int64{}
	for _, one := range got.Works {
		sizes[one.Id] = one.Bytes
		if (one.RecoverableUntil != nil) != (one.Id == deleted.ID) {
			t.Errorf("%s is recoverable until %v", one.Name, one.RecoverableUntil)
		}
	}
	if len(got.Works) != 2 || sizes[deleted.ID] != 250 {
		t.Errorf("works = %+v, want 250 bytes for the deleted one and 100 for one other", got.Works)
	}
}
