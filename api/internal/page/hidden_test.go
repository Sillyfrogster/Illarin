package page_test

import (
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/format/theme"
	"github.com/jackc/pgx/v5/pgxpool"
)

const hiddenCanary = "hidden-canary-8d20af"

var fileAddress = regexp.MustCompile(`/media/files/([0-9a-f-]{36})`)

func TestHiddenWorkCannotBeRead(t *testing.T) {
	t.Parallel()
	for _, one := range []struct {
		name string
		hide string
	}{
		{"draft", ""},
		{"taken down", `update works set taken_down_at = now(), taken_down_by = owner_id, taken_down_reason = 'Review' where id = $1`},
		{"deleted", `update works set deleted_at = now(), recoverable_until = now() + interval '30 days' where id = $1`},
	} {
		t.Run(one.name, func(t *testing.T) {
			t.Parallel()
			router, session, works, pool := harness.NewVerifiedUploadRouterWithPool(t, apitest.RegistryWith(t, theme.SillyTavernModule{}))
			metadata := apitest.ExampleMetadata(hiddenCanary)
			metadata["filename"] = "theme.json"
			metadata["_keepDraft"] = one.hide == ""
			workID := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, router, session, works, metadata, themeWithFont()))
			fileID := themeFile(t, apitest.FetchWork(t, router, session, workID))
			hide(t, pool, one.hide, workID)
			reader := apitest.SignUp(t, router, "reader@example.com", "signed.reader")

			for who, viewer := range map[string]*http.Cookie{"signed out": nil, "another account": reader} {
				for path, answer := range apitest.ReadEverything(t, router, viewer, "verified.creator", workID, fileID) {
					redirect, body, _ := strings.Cut(answer, "\n")
					if redirect != "" || strings.Contains(body, hiddenCanary) || strings.Contains(body, workID) {
						t.Errorf("%s read the work at %s", who, path)
					}
				}
			}
		})
	}
}

func TestReaderGetsOnlyPublishedText(t *testing.T) {
	t.Parallel()
	router, session := harness.NewVerifiedRouter(t)
	workID := apitest.PublishedCharacter(t, router, session)
	if got := apitest.SavePart(t, router, session, workID, "description", `{"text":"`+hiddenCanary+`"}`); got.Code != http.StatusOK {
		t.Fatalf("save an unpublished change: %d %s", got.Code, got.Body.String())
	}
	for path, answer := range apitest.ReadEverything(t, router, nil, "verified.creator", workID, workID) {
		if strings.Contains(answer, hiddenCanary) {
			t.Errorf("a reader got the unpublished change at %s", path)
		}
	}
}

func TestThemeFontSentAsAddress(t *testing.T) {
	t.Parallel()
	router, session, works, _ := harness.NewVerifiedUploadRouterWithPool(t, apitest.RegistryWith(t, theme.SillyTavernModule{}))
	metadata := apitest.ExampleMetadata("Violet hour")
	metadata["filename"] = "theme.json"
	workID := apitest.WorkIDFromUpload(t, apitest.UploadAndFinish(t, router, session, works, metadata, themeWithFont()))

	page := apitest.FetchWork(t, router, nil, workID)
	if strings.Contains(string(page.Parts["stylesheets"].Content), themeFont()) {
		t.Error("the page still carries the font as text")
	}
	font := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/media/files/"+themeFile(t, page), nil))
	if font.Code != http.StatusOK || font.Header().Get("X-Accel-Redirect") == "" {
		t.Errorf("the font answered %d with %v", font.Code, font.Header())
	}
	download := apitest.Send(t, router, httptest.NewRequest(http.MethodGet, "/download/"+workID+"/theme_sillytavern", nil))
	if download.Code != http.StatusOK || !strings.Contains(download.Body.String(), themeFont()) {
		t.Errorf("the download answered %d and lost the font", download.Code)
	}
}

func hide(t *testing.T, pool *pgxpool.Pool, statement, workID string) {
	t.Helper()
	if statement == "" {
		return
	}
	if _, err := pool.Exec(t.Context(), statement, workID); err != nil {
		t.Fatalf("hide the work: %v", err)
	}
}

func themeFont() string {
	return base64.StdEncoding.EncodeToString([]byte(strings.Repeat("an invented font ", 40)))
}

func themeWithFont() []byte {
	return []byte(`{"name":"Violet hour","main_text_color":"rgba(244,241,246,1)","blur_strength":8,"custom_css":"@font-face{font-family:Lantern;src:url('data:font/woff2;base64,` +
		themeFont() + `')}"}`)
}

func themeFile(t *testing.T, page apitest.StartedWork) string {
	t.Helper()
	found := fileAddress.FindStringSubmatch(string(page.Parts["stylesheets"].Content))
	if found == nil {
		t.Fatalf("the theme names no stored file: %s", page.Parts["stylesheets"].Content)
	}
	return found[1]
}
