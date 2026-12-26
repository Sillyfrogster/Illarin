package version

import (
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
)

type Handlers struct {
	versions *Service
}

func NewHandlers(versions *Service) *Handlers {
	return &Handlers{versions: versions}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodGet, "/v1/works/:id/versions", d.JSON, h.ListWorkVersions)
	routes.Handle(http.MethodPost, "/v1/works/:id/versions", d.JSON, h.PublishWorkVersion)
	routes.Handle(http.MethodDelete, "/v1/works/:id/versions/drafted-changes", d.JSON, h.DiscardDraftedChanges)
	routes.Handle(http.MethodPost, "/v1/works/:id/versions/:number/restore", d.JSON, h.RestoreWorkVersion)
	routes.Handle(http.MethodPatch, "/v1/works/:id/versions/:number/notes", d.JSON, h.CorrectWorkVersionNotes)
	routes.Handle(http.MethodPost, "/v1/works/:id/versions/:number/withdraw", d.JSON, h.WithdrawWorkVersion)
	registerAliases(routes, h)
}
