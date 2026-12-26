package apitest

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// ReadEverything asks every GET route the router has about one work, so a new route is covered too
func ReadEverything(t *testing.T, r *gin.Engine, session *http.Cookie, handle, workID, fileID string) map[string]string {
	t.Helper()
	answers := map[string]string{}
	for _, route := range r.Routes() {
		if route.Method != http.MethodGet {
			continue
		}
		id := workID
		if strings.HasPrefix(route.Path, "/media/files/") {
			id = fileID
		}
		for _, format := range []string{"theme_lumiverse", "theme_sillytavern", "preset_lumiverse", "preset_sillytavern"} {
			path := strings.NewReplacer(
				":format", format, ":handle", handle, ":number", "1", ":id", id,
			).Replace(route.Path)
			if at := strings.Index(path, ":"); at >= 0 {
				path = path[:at] + uuid.NewString()
			}
			if _, read := answers[path]; read {
				continue
			}
			request := httptest.NewRequest(http.MethodGet, path, nil)
			if session != nil {
				request = Authorized(request, session)
			}
			answer := Send(t, r, request)
			answers[path] = answer.Header().Get("X-Accel-Redirect") + "\n" + answer.Body.String()
		}
	}
	return answers
}
