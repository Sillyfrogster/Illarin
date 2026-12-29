package page

import (
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
)

type Handlers struct {
	works         *Service
	accounts      *account.Service
	sends         *connect.Sends
	notifications *notify.Service
}

func NewHandlers(
	works *Service,
	accounts *account.Service,
	sends *connect.Sends,
	notifications *notify.Service,
) *Handlers {
	return &Handlers{works: works, accounts: accounts, sends: sends, notifications: notifications}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodGet, "/v1/works", d.JSON, h.ListWorks)
	routes.Handle(http.MethodGet, "/v1/apps", d.JSON, h.ListApps)
	routes.Handle(http.MethodGet, "/v1/suggestions", d.JSON, h.Suggest)
	routes.Handle(http.MethodDelete, "/v1/works/:id", d.JSON, h.DeleteWork)
	routes.Handle(http.MethodGet, "/v1/works/:id", d.JSON, h.GetWork)
	routes.Handle(http.MethodPost, "/v1/works/:id/restore", d.JSON, h.RestoreWork)
	routes.Handle(http.MethodPost, "/v1/works/:id/views", d.JSON, h.RecordView)
	routes.Handle(http.MethodPut, "/v1/works/:id/details", d.JSON, h.SetWorkDetails)
	routes.Handle(http.MethodPut, "/v1/works/:id/parts/:role", d.JSON, h.SavePart)
	routes.Handle(http.MethodPost, "/v1/works/:id/publish", d.JSON, h.PublishWork)
	routes.Handle(http.MethodPut, "/v1/works/:id/visibility", d.JSON, h.SetWorkVisibility)
	routes.Handle(http.MethodGet, "/v1/profiles/:handle/deleted", d.JSON, h.ListDeletedWorks)
	routes.Handle(http.MethodGet, "/v1/account/storage", d.JSON, h.GetAccountStorage)
	routes.Handle(http.MethodGet, "/v1/works/:id/preserved", d.JSON, h.ListPreservedData)
	routes.Handle(http.MethodDelete, "/v1/works/:id/preserved/:namespace", d.JSON, h.DeletePreservedData)
}
