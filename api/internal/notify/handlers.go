package notify

import (
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
)

type Handlers struct {
	notifications *Service
}

func NewHandlers(notifications *Service) *Handlers {
	return &Handlers{notifications: notifications}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodPut, "/v1/works/:id/follow", d.JSON, h.FollowWork)
	routes.Handle(http.MethodDelete, "/v1/works/:id/follow", d.JSON, h.StopFollowingWork)
	routes.Handle(http.MethodDelete, "/v1/notifications", d.JSON, h.ClearNotifications)
	routes.Handle(http.MethodGet, "/v1/notifications", d.JSON, h.ListNotifications)
	routes.Handle(http.MethodGet, "/v1/notifications/unread", d.JSON, h.CountUnreadNotifications)
	routes.Handle(http.MethodPost, "/v1/notifications/read", d.JSON, h.MarkAllNotificationsRead)
	routes.Handle(http.MethodDelete, "/v1/notifications/:id", d.JSON, h.RemoveNotification)
	routes.Handle(http.MethodGet, "/v1/notifications/stopped", d.JSON, h.GetStoppedNotifications)
	routes.Handle(http.MethodPut, "/v1/notifications/stopped/:type", d.JSON, h.StopNotifications)
	routes.Handle(http.MethodDelete, "/v1/notifications/stopped/:type", d.JSON, h.StartNotifications)
	registerAliases(routes, h)
}
