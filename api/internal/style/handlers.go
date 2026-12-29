package style

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
)

const requestBytes = 16 << 10

type Handlers struct {
	styles *Service
}

func Register(routes api.Routes, styles *Service) {
	h := &Handlers{styles: styles}
	d := routes.Deadlines
	routes.Handle(http.MethodGet, "/v1/account/styles", d.JSON, h.List)
	routes.Handle(http.MethodPost, "/v1/account/styles", d.JSON, h.Save)
	routes.Handle(http.MethodPut, "/v1/account/styles/:id", d.JSON, h.Change)
	routes.Handle(http.MethodDelete, "/v1/account/styles/:id", d.JSON, h.Delete)
}

func (h *Handlers) List(c *gin.Context) {
	current, ok := api.SignedIn(c, "seeing your saved styles")
	if !ok {
		return
	}
	found, err := h.styles.List(c.Request.Context(), current.ID)
	if err != nil {
		api.Fail(c, err, "Your saved styles didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) Save(c *gin.Context) {
	current, ok := api.SignedIn(c, "saving a style")
	if !ok {
		return
	}
	var asked SaveStyleRequest
	if !api.ReadBoundedJSON(c, &asked, requestBytes, "That style is too large to save.") {
		return
	}
	if err := h.styles.Save(c.Request.Context(), current.ID, asked); err != nil {
		refuse(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) Change(c *gin.Context) {
	current, ok := api.SignedIn(c, "changing a saved style")
	if !ok {
		return
	}
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	var asked ChangeStyleRequest
	if !api.ReadBoundedJSON(c, &asked, requestBytes, "That style is too large to save.") {
		return
	}
	if err := h.styles.Change(c.Request.Context(), current.ID, id, asked); err != nil {
		refuse(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) Delete(c *gin.Context) {
	current, ok := api.SignedIn(c, "deleting a saved style")
	if !ok {
		return
	}
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	if err := h.styles.Delete(c.Request.Context(), current.ID, id); err != nil {
		refuse(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func refuse(c *gin.Context, err error) {
	switch {
	case errors.Is(err, ErrName):
		api.RefuseField(c, http.StatusBadRequest, "name", "Use 1 to 40 letters.")
	case errors.Is(err, ErrStyle):
		api.RefuseField(c, http.StatusBadRequest, "style", "That style can't be saved.")
	case errors.Is(err, ErrFull):
		api.Refuse(c, http.StatusConflict, "All your saved styles are used. Delete one or save over it.")
	case errors.Is(err, ErrLocked):
		api.Refuse(c, http.StatusConflict, "That style is locked until you support Illarin again.")
	case errors.Is(err, ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "That style was deleted.")
	default:
		api.Fail(c, err, "That wasn't saved. Try again.")
	}
}
