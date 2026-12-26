package edit

import (
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
)

type Handlers struct {
	parts *Service
}

func NewHandlers(parts *Service) *Handlers {
	return &Handlers{parts: parts}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodPut, "/v1/works/:id/parts/:role", d.JSON, h.SavePart)
}
