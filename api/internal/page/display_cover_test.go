package page_test

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/gif"
	"net/url"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/version"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func movingPicture(t *testing.T) []byte {
	t.Helper()
	frames := &gif.GIF{}
	for _, shade := range []color.Color{color.Black, color.White} {
		frames.Image = append(frames.Image, image.NewPaletted(image.Rect(0, 0, 40, 60), color.Palette{shade}))
		frames.Delay = append(frames.Delay, 10)
	}
	var encoded bytes.Buffer
	if err := gif.EncodeAll(&encoded, frames); err != nil {
		t.Fatal(err)
	}
	return encoded.Bytes()
}

func setSupport(t *testing.T, svc *work.Service, owner uuid.UUID, active bool) {
	t.Helper()
	sql := `insert into given_support (user_id, starts_on) values ($1, current_date - 60)`
	if !active {
		sql = `update given_support set ends_on = current_date - 1 where user_id = $1`
	}
	if _, err := svc.Pool().Exec(t.Context(), sql, owner); err != nil {
		t.Fatal(err)
	}
}

func addDisplayCover(t *testing.T, svc *work.Service, owner, id uuid.UUID) (work.Media, error) {
	t.Helper()
	return svc.AddMedia(t.Context(), work.AddMediaInput{
		OwnerID: owner, WorkID: id, Role: work.MediaDisplayCover, File: bytes.NewReader(movingPicture(t)),
	}, apitest.CurrentCandidate(t, svc, id))
}

func publishDisplayCover(t *testing.T, svc *work.Service, owner, id uuid.UUID) uuid.UUID {
	t.Helper()
	setSupport(t, svc, owner, true)
	added, err := addDisplayCover(t, svc, owner, id)
	if err != nil {
		t.Fatal(err)
	}
	updatePage(t, svc, id)
	return added.ID
}

func updatePage(t *testing.T, svc *work.Service, id uuid.UUID) {
	t.Helper()
	if _, err := svc.Pool().Exec(t.Context(), `select update_published_page($1)`, id); err != nil {
		t.Fatal(err)
	}
}

func shownCover(t *testing.T, svc *work.Service, id uuid.UUID, preference work.NSFWPreference) (page.Cover, *page.DisplayCover) {
	t.Helper()
	listed, err := apitest.Pages(svc).Listed(t.Context(), []uuid.UUID{id}, preference)
	if err != nil {
		t.Fatal(err)
	}
	found, err := apitest.Pages(svc).Detail(t.Context(), id, nil, preference)
	if err != nil {
		t.Fatal(err)
	}
	if listed[id].Cover == nil {
		return page.Cover{}, found.DisplayCover
	}
	return *listed[id].Cover, found.DisplayCover
}

func TestDisplayCoverFollowsSupport(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	owner, id := apitest.PublishedWork(t, svc, "cover.maker")
	cover := publishDisplayCover(t, svc, owner, id)
	request := work.MediaRequest{MediaID: cover, Size: mediaproc.Moving, Version: mediaproc.ImageSizeVersion}

	for at, active := range []bool{true, false, true} {
		if at > 0 {
			setSupport(t, svc, owner, active)
		}
		card, shown := shownCover(t, svc, id, work.NSFWShown)
		if got := strings.Contains(card.MovingURL, cover.String()); got != active {
			t.Errorf("with support %t, Browse moves it: %t", active, got)
		}
		if strings.Contains(card.OwnURL, cover.String()) {
			t.Errorf("with support %t, a link shows the display cover", active)
		}
		if got := shown != nil && strings.Contains(shown.MovingUrl, cover.String()); got != active {
			t.Errorf("with support %t, the page moves it: %t", active, got)
		}
		_, err := svc.ImageSize(t.Context(), request)
		if active && err != nil || !active && !errors.Is(err, work.ErrMediaNotFound) {
			t.Errorf("with support %t, the picture answers %v", active, err)
		}
	}
}

func TestDisplayCoverNeedsSupport(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	owner, id := apitest.PublishedWork(t, svc, "no.support")
	if _, err := addDisplayCover(t, svc, owner, id); !errors.Is(err, work.ErrSupportersOnly) {
		t.Fatalf("error = %v, want ErrSupportersOnly", err)
	}
}

func TestSupportersGetMoreSpace(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	owner, id := apitest.PublishedWork(t, svc, "space.maker")
	settings := work.DefaultUploadSettings()
	settings.AccountStorageCapBytes, settings.SupporterStorageCapBytes = 1, 1<<20
	limited := work.NewServiceWithUploadSettings(pool, svc.Registry(), svc.Store(), settings)
	add := func() error {
		_, err := limited.AddMedia(t.Context(), work.AddMediaInput{
			OwnerID: owner, WorkID: id, Role: work.MediaGallery, File: bytes.NewReader(movingPicture(t)),
		}, apitest.CurrentCandidate(t, svc, id))
		return err
	}
	if err := add(); !errors.Is(err, work.ErrStorageCap) {
		t.Fatalf("without support: %v, want ErrStorageCap", err)
	}
	setSupport(t, svc, owner, true)
	if err := add(); err != nil {
		t.Fatalf("with support: %v", err)
	}
}

func TestMovingAvatarFollowsSupport(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	owner := apitest.Owner(t, svc, "avatar.maker")
	accounts := apitest.NewAccounts(pool, &apitest.VerificationOutbox{}, nil, apitest.MediaLibrary(svc.Store()))
	found, err := accounts.SetPicture(t.Context(), api.Account{ID: owner, Handle: "avatar.maker"}, account.Avatar, bytes.NewReader(movingPicture(t)))
	if err != nil {
		t.Fatal(err)
	}
	for _, active := range []bool{false, true} {
		if active {
			setSupport(t, svc, owner, true)
		}
		_, _, err := accounts.AvatarImageSize(t.Context(), found.Avatar.MediaID, mediaproc.Moving, mediaproc.ImageSizeVersion)
		if active && err != nil || !active && !errors.Is(err, account.ErrProfileMediaNotFound) {
			t.Errorf("with support %t, the moving picture answers %v", active, err)
		}
	}
}

func TestAdultDisplayCoverStaysBlurred(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	owner, id := apitest.PublishedWork(t, svc, "adult.maker")
	publishDisplayCover(t, svc, owner, id)
	if _, err := pool.Exec(t.Context(), `update works set adult_by_staff = true where id = $1`, id); err != nil {
		t.Fatal(err)
	}
	card, shown := shownCover(t, svc, id, work.NSFWBlurred)
	if card.MovingURL != "" || !strings.Contains(card.URL, "_blurred") {
		t.Errorf("Browse shows %+v", card)
	}
	if shown == nil || !strings.Contains(shown.MovingUrl, "_blurred") || !strings.Contains(shown.DetailUrl, "_blurred") {
		t.Errorf("the page shows %+v", shown)
	}
}

func TestDraftDisplayCoverIsPrivate(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	owner, id := apitest.PublishedWork(t, svc, "draft.maker")
	setSupport(t, svc, owner, true)
	added, err := addDisplayCover(t, svc, owner, id)
	if err != nil {
		t.Fatal(err)
	}
	request := work.MediaRequest{MediaID: added.ID, Size: mediaproc.Moving, Version: mediaproc.ImageSizeVersion}
	if _, err := svc.ImageSize(t.Context(), request); !errors.Is(err, work.ErrMediaNotFound) {
		t.Errorf("a visitor gets %v, want ErrMediaNotFound", err)
	}
	signed, _ := url.Parse(svc.ImageAddress(added.ID, mediaproc.Moving, false, true))
	request.ViewerID = &owner
	request.Expires, request.Signature = signed.Query().Get("expires"), signed.Query().Get("signature")
	if _, err := svc.ImageSize(t.Context(), request); err != nil {
		t.Errorf("the owner gets %v", err)
	}
}

func TestDisplayCoverStaysOutOfFiles(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.WorksWithRegistry(t, apitest.Registry(t))
	owner := apitest.Owner(t, svc, "file.maker")
	setSupport(t, svc, owner, true)
	files := func(id uuid.UUID) string {
		var written strings.Builder
		if err := pgx.BeginFunc(t.Context(), svc.Pool(), func(tx pgx.Tx) error {
			version, err := work.ReadWorking(t.Context(), tx, id)
			if err != nil {
				return err
			}
			every, err := apitest.Downloads(svc).EveryFile(t.Context(), tx, id, version)
			for _, file := range every {
				if file.Failed != nil {
					return file.Failed
				}
				written.WriteString(file.Format)
				written.Write(file.Body)
			}
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return written.String()
	}
	for _, kind := range []string{"character", "lorebook", "preset", "theme", "extension", "pack"} {
		id := apitest.EmptyDraft(t, svc, owner, kind)
		before := files(id)
		added, err := addDisplayCover(t, svc, owner, id)
		if err != nil {
			t.Fatalf("%s: %v", kind, err)
		}
		if files(id) != before {
			t.Errorf("a %s file changes with a display cover", kind)
		}
		sent, err := svc.SendableWork(t.Context(), svc.Pool(), id, owner)
		if err != nil {
			t.Fatalf("%s: %v", kind, err)
		}
		for _, picture := range sent.Pictures {
			if picture.MediaID == added.ID {
				t.Errorf("a %s delivery carries the display cover", kind)
			}
		}
	}
}

func TestRestoringKeepsDisplayCover(t *testing.T) {
	t.Parallel()
	svc, _ := apitest.Works(t)
	owner, id := apitest.PublishedWork(t, svc, "restorer")
	cover := publishDisplayCover(t, svc, owner, id)
	if err := version.NewService(svc.Pool(), svc).RestoreVersion(
		t.Context(), owner, id, 1, apitest.CurrentCandidate(t, svc, id),
	); err != nil {
		t.Fatal(err)
	}
	updatePage(t, svc, id)
	if card, _ := shownCover(t, svc, id, work.NSFWShown); !strings.Contains(card.URL, cover.String()) {
		t.Fatalf("Browse shows %q after restoring", card.URL)
	}
}

func TestPageThemeFollowsSupport(t *testing.T) {
	t.Parallel()
	svc, pool := apitest.Works(t)
	owner, id := apitest.PublishedWork(t, svc, "theme.maker")
	if _, err := pool.Exec(t.Context(), `select start_draft($1)`, id); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(), `update work_versions set look = '{"worn": "garden"}' where work_id = $1 and number is null`, id); err != nil {
		t.Fatal(err)
	}
	updatePage(t, svc, id)
	for _, active := range []bool{false, true} {
		if active {
			setSupport(t, svc, owner, true)
		}
		found, err := apitest.Pages(svc).Detail(t.Context(), id, nil, work.NSFWShown)
		if err != nil {
			t.Fatal(err)
		}
		if worn := strings.Contains(string(found.Look), "garden"); worn != active {
			t.Errorf("with support %t, visitors get the theme: %t", active, worn)
		}
	}
}
