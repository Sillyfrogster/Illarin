package photo_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format/theme"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/photo"
	"github.com/Sillyfrogster/Illarin/api/internal/version"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

type apps struct {
	version string
	broken  string
}

func (a *apps) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/apps" {
		fmt.Fprintf(w, `{"sillytavern": %q}`, a.version)
		return
	}
	body, _ := io.ReadAll(r.Body)
	if a.broken != "" && strings.Contains(string(body), a.broken) {
		http.Error(w, "nothing to see", http.StatusUnprocessableEntity)
		return
	}
	_ = json.NewEncoder(w).Encode([]photo.Shot{{Screen: "chat", Device: "desktop", Mode: "dark", Image: picture}})
}

var picture []byte

func start(t *testing.T) (*work.Service, *photo.Service, *apps) {
	t.Helper()
	picture = apitest.PNG(t, 40, 25)
	works, pool := apitest.WorksWithRegistry(t, apitest.RegistryWith(t, theme.SillyTavernModule{}))
	socket := filepath.Join(t.TempDir(), "photos.sock")
	listener, err := net.Listen("unix", socket)
	if err != nil {
		t.Fatal(err)
	}
	running := &apps{version: "1"}
	server := &httptest.Server{Listener: listener, Config: &http.Server{Handler: running}}
	server.Start()
	t.Cleanup(server.Close)
	photos := photo.NewService(pool, works.Store(), apitest.MediaLibrary(works.Store()), socket, apitest.Downloads(works).WriteTheme)
	return works, photos, running
}

func publishTheme(t *testing.T, works *work.Service, owner uuid.UUID, name string) uuid.UUID {
	t.Helper()
	made := apitest.UploadOne(t, works, owner, "theme.json",
		fmt.Appendf(nil, `{"name":%q,"main_text_color":"rgba(1,2,3,1)","blur_strength":1}`, name))
	apitest.PublishAs(t, works, owner, made.ID, name, false, nil)
	return made.ID
}

func takeNext(t *testing.T, photos *photo.Service, want uuid.UUID) {
	t.Helper()
	took, err := photos.TakeNext(t.Context())
	if err != nil || took != want {
		t.Fatalf("photographed %s, %v; want %s", took, err, want)
	}
}

func kept(t *testing.T, works *work.Service, id uuid.UUID) (photoID uuid.UUID, many int) {
	t.Helper()
	if err := works.Pool().QueryRow(t.Context(), `
		select coalesce((array_agg(id))[1], gen_random_uuid()), count(*) from theme_photos where work_id = $1
	`, id).Scan(&photoID, &many); err != nil {
		t.Fatal(err)
	}
	return photoID, many
}

func TestNewVersionReplacesPhotos(t *testing.T) {
	works, photos, _ := start(t)
	owner := apitest.Owner(t, works, "maker")
	id := publishTheme(t, works, owner, "Midnight")
	takeNext(t, photos, id)
	takeNext(t, photos, uuid.Nil)
	first, _ := kept(t, works, id)

	apitest.WritePart(t, works, owner, id, part.RoleStylesheets, part.StylesheetSet{
		Global: ".mes { color: red; }", Stylesheets: []part.Stylesheet{}, Files: []part.StylesheetFile{},
	})
	takeNext(t, photos, uuid.Nil)
	if _, _, err := version.NewService(works.Pool(), works).PublishVersion(t.Context(),
		version.PublishRequest{OwnerID: owner, WorkID: id}, apitest.CurrentCandidate(t, works, id)); err != nil {
		t.Fatal(err)
	}
	takeNext(t, photos, id)
	if second, many := kept(t, works, id); many != 1 || second == first {
		t.Errorf("%d photos kept, want only the new version's", many)
	}
}

func TestFailedVersionDropsOldPhotos(t *testing.T) {
	works, photos, running := start(t)
	owner := apitest.Owner(t, works, "maker")
	id := publishTheme(t, works, owner, "Midnight")
	takeNext(t, photos, id)
	apitest.WritePart(t, works, owner, id, part.RoleStylesheets, part.StylesheetSet{
		Global: "broken", Stylesheets: []part.Stylesheet{}, Files: []part.StylesheetFile{},
	})
	if _, _, err := version.NewService(works.Pool(), works).PublishVersion(t.Context(),
		version.PublishRequest{OwnerID: owner, WorkID: id}, apitest.CurrentCandidate(t, works, id)); err != nil {
		t.Fatal(err)
	}
	running.broken = "broken"
	for range 3 {
		if _, many := kept(t, works, id); many != 1 {
			t.Fatalf("%d photos kept while a try is left, want the earlier one", many)
		}
		if _, err := photos.TakeNext(t.Context()); !errors.Is(err, photo.ErrRefused) {
			t.Fatalf("the broken version answered %v", err)
		}
		if _, err := works.Pool().Exec(t.Context(), `update theme_photo_tries set tried_at = now() - interval '1 hour'`); err != nil {
			t.Fatal(err)
		}
	}
	takeNext(t, photos, uuid.Nil)
	if _, many := kept(t, works, id); many != 0 {
		t.Errorf("%d photos of the earlier version stayed up", many)
	}
}

func TestAppUpdateRetakesPhotos(t *testing.T) {
	works, photos, running := start(t)
	id := publishTheme(t, works, apitest.Owner(t, works, "maker"), "Midnight")
	takeNext(t, photos, id)
	first, _ := kept(t, works, id)
	running.version = "2"
	takeNext(t, photos, id)
	takeNext(t, photos, uuid.Nil)
	if second, many := kept(t, works, id); many != 1 || second == first {
		t.Errorf("%d photos kept, want only the ones from the new app", many)
	}
}

func TestCleanupKeepsPhotosInUse(t *testing.T) {
	works, photos, _ := start(t)
	id := publishTheme(t, works, apitest.Owner(t, works, "maker"), "Midnight")
	takeNext(t, photos, id)
	later := func() time.Time { return time.Now().Add(72 * time.Hour) }
	for range 2 {
		if _, err := apitest.CleanupAt(works, later).Cleanup(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	photoID, _ := kept(t, works, id)
	if _, _, _, err := photos.ImageSize(t.Context(), photoID, photo.Full, mediaproc.ImageSizeVersion, nil); err != nil {
		t.Errorf("a photo in use was cleaned up: %v", err)
	}
}

func TestBrokenThemeFailsAlone(t *testing.T) {
	works, photos, running := start(t)
	owner := apitest.Owner(t, works, "maker")
	broken := publishTheme(t, works, owner, "Broken")
	fine := publishTheme(t, works, owner, "Fine")
	running.broken = "Broken"
	fail := func() {
		t.Helper()
		if took, err := photos.TakeNext(t.Context()); took != broken || !errors.Is(err, photo.ErrRefused) {
			t.Fatalf("photographed %s, %v; want %s refused", took, err, broken)
		}
	}
	fail()
	takeNext(t, photos, fine)
	takeNext(t, photos, uuid.Nil)
	for range 2 {
		if _, err := works.Pool().Exec(t.Context(), `update theme_photo_tries set tried_at = now() - interval '1 hour'`); err != nil {
			t.Fatal(err)
		}
		fail()
	}
	if _, err := works.Pool().Exec(t.Context(), `update theme_photo_tries set tried_at = now() - interval '1 hour'`); err != nil {
		t.Fatal(err)
	}
	takeNext(t, photos, uuid.Nil)
}

func TestTakenDownPhotosAreHidden(t *testing.T) {
	works, photos, _ := start(t)
	owner := apitest.Owner(t, works, "maker")
	id := publishTheme(t, works, owner, "Midnight")
	takeNext(t, photos, id)
	photoID, _ := kept(t, works, id)
	see := func(viewer *uuid.UUID) (bool, error) {
		_, _, private, err := photos.ImageSize(t.Context(), photoID, "medium", mediaproc.ImageSizeVersion, viewer)
		return private, err
	}
	if private, err := see(nil); err != nil || private {
		t.Fatalf("a published photo: private %v, %v", private, err)
	}
	if _, err := works.Pool().Exec(t.Context(), `
		update works set taken_down_at = now(), taken_down_by = owner_id, taken_down_reason = 'Review' where id = $1
	`, id); err != nil {
		t.Fatal(err)
	}
	if _, err := see(nil); !errors.Is(err, photo.ErrNotFound) {
		t.Errorf("a stranger opened a taken-down photo: %v", err)
	}
	if private, err := see(&owner); err != nil || !private {
		t.Errorf("its owner sees it with private %v, %v; want true", private, err)
	}
}
