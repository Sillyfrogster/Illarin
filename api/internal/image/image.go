// Package image serves the pictures a work, a profile or a post owns
package image

import (
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/blog"
	"github.com/Sillyfrogster/Illarin/api/internal/outside"
	"github.com/Sillyfrogster/Illarin/api/internal/photo"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
)

type Handlers struct {
	works          *work.Service
	accounts       *account.Service
	posts          *blog.Service
	photos         *photo.Service
	outside        outside.Pictures
	maxUploadBytes int64
}

func NewHandlers(
	works *work.Service,
	accounts *account.Service,
	posts *blog.Service,
	photos *photo.Service,
	maxUploadBytes int64,
) *Handlers {
	return &Handlers{
		works:          works,
		accounts:       accounts,
		posts:          posts,
		photos:         photos,
		outside:        outside.NewPictures(),
		maxUploadBytes: maxUploadBytes,
	}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodGet, "/v1/works/:id/media", d.JSON, h.ListMedia)
	routes.Handle(http.MethodPost, "/v1/works/:id/media", d.Upload, h.AddMedia)
	routes.Handle(http.MethodGet, "/v1/works/:id/preserved-picture", d.Upload, h.GetPreservedPicture)
	routes.Handle(http.MethodPost, "/v1/works/:id/preserved-picture", d.Upload, h.AddPreservedPicture)
	routes.Handle(http.MethodDelete, "/v1/works/:id/display-cover", d.JSON, h.RemoveDisplayCover)
	routes.Handle(http.MethodPost, "/v1/pictures/copy", d.Upload, h.CopyPicture)
	routes.Handle(http.MethodGet, "/media/:media_id/:size/:image_size_version", d.Download, h.GetImageSize)
	routes.Handle(http.MethodGet, "/media/files/:id", d.Download, h.GetFile)
}
