package support

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
)

type Handlers struct {
	support *Service
}

func Register(routes api.Routes, support *Service) {
	h := &Handlers{support: support}
	d := routes.Deadlines
	routes.Handle(http.MethodGet, "/v1/support", d.JSON, h.GetSupporters)
	routes.Handle(http.MethodGet, "/v1/support/bill", d.JSON, h.GetBill)
	routes.Handle(http.MethodGet, "/v1/account/support", d.JSON, h.GetOwn)
	routes.Handle(http.MethodPut, "/v1/account/support", d.JSON, h.SaveOwn)
	routes.Handle(http.MethodGet, "/v1/auth/patreon", d.JSON, h.BeginPatreon)
	routes.Handle(http.MethodGet, "/v1/auth/patreon/callback", d.Verify, h.CompletePatreon)
	routes.Handle(http.MethodDelete, "/v1/account/patreon", d.JSON, h.DisconnectPatreon)
	routes.Handle(http.MethodPost, "/v1/patreon/notices", d.JSON, h.TakeNotice)
}

func (h *Handlers) GetSupporters(c *gin.Context) {
	found, err := h.support.Supporters(c.Request.Context())
	if err != nil {
		api.Fail(c, err, "The supporters didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) GetBill(c *gin.Context) {
	bill, err := h.support.Bill(c.Request.Context())
	if err != nil {
		api.Fail(c, err, "The bill didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, bill)
}

func (h *Handlers) GetOwn(c *gin.Context) {
	current, ok := api.SignedIn(c, "seeing your support")
	if !ok {
		return
	}
	own, err := h.support.Own(c.Request.Context(), current.ID)
	if err != nil {
		api.Fail(c, err, "Your support didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, own)
}

func (h *Handlers) SaveOwn(c *gin.Context) {
	current, ok := api.SignedIn(c, "changing how you're shown")
	if !ok {
		return
	}
	var request SaveSupportRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send your choices as JSON.")
		return
	}
	err := h.support.Save(c.Request.Context(), current.ID, request)
	switch {
	case errors.Is(err, ErrNameStyle):
		api.RefuseField(c, http.StatusBadRequest, "nameStyle", "Choose one of the listed styles.")
	case errors.Is(err, ErrSiteColor):
		api.RefuseField(c, http.StatusBadRequest, "siteColor", "Choose one of the listed colors.")
	case err != nil:
		api.Fail(c, err, "That wasn't saved. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}
