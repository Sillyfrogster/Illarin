package version

import (
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
)

// registerAliases serves the paths this package had before the renames, for sixty days
func registerAliases(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodGet, "/v1/works/:id/updates", d.JSON, h.ListWorkVersions)
	routes.Handle(http.MethodPost, "/v1/works/:id/updates", d.JSON, h.PublishWorkVersion)
	routes.Handle(http.MethodPost, "/v1/works/:id/updates/:number/restore", d.JSON, h.RestoreWorkVersion)
	routes.Handle(http.MethodPatch, "/v1/works/:id/updates/:number/notes", d.JSON, h.CorrectWorkVersionNotes)
	routes.Handle(http.MethodPost, "/v1/works/:id/updates/:number/withdraw", d.JSON, h.WithdrawWorkVersion)
	routes.Handle(http.MethodGet, "/v1/assets/:id/updates", d.JSON, h.ListWorkVersions)
	routes.Handle(http.MethodPost, "/v1/assets/:id/updates", d.JSON, h.PublishWorkVersion)
	routes.Handle(http.MethodPost, "/v1/assets/:id/updates/:number/restore", d.JSON, h.RestoreWorkVersion)
	routes.Handle(http.MethodPatch, "/v1/assets/:id/updates/:number/notes", d.JSON, h.CorrectWorkVersionNotes)
	routes.Handle(http.MethodPost, "/v1/assets/:id/updates/:number/withdraw", d.JSON, h.WithdrawWorkVersion)
}
