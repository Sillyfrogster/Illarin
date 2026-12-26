package upload

import (
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
)

type Handlers struct {
	uploads        *Service
	maxUploadBytes int64
}

func NewHandlers(uploads *Service, maxUploadBytes int64) *Handlers {
	return &Handlers{uploads: uploads, maxUploadBytes: maxUploadBytes}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodPost, "/v1/works", d.Upload, h.CreateWork)
	routes.Handle(http.MethodGet, "/v1/works/:id/original-file", d.JSON, h.GetWorkReplacement)
	routes.Handle(http.MethodPost, "/v1/works/:id/original-file", d.Upload, h.AddWorkOriginalFile)
	routes.Handle(http.MethodPost, "/v1/works/:id/original-file/:operationId/accept", d.JSON, h.AcceptWorkOriginalFile)
	routes.Handle(http.MethodDelete, "/v1/works/:id/original-file/:operationId", d.JSON, h.CancelWorkOriginalFile)
	routes.Handle(http.MethodGet, "/v1/uploads/:id", d.JSON, h.GetUpload)
	registerAliases(routes, h)
}
