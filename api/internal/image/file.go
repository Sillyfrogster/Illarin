package image

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

// GetFile serves a font or picture from inside a theme, never as a page a browser would run
func (h *Handlers) GetFile(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	viewerID, ok := api.ViewerID(c)
	if !ok {
		return
	}
	file, err := h.works.File(c.Request.Context(), id, viewerID)
	if errors.Is(err, work.ErrMediaNotFound) {
		api.Refuse(c, http.StatusNotFound, "no such file")
		return
	}
	if err != nil {
		api.Fail(c, err, "The file didn't load. Try again.")
		return
	}
	cache := "private, no-store"
	if file.Shown {
		cache = "public, max-age=3600"
	}
	c.Header("Cache-Control", cache)
	c.Header("Content-Disposition", "attachment")
	c.Header("Content-Security-Policy", "default-src 'none'; sandbox")
	c.Header("Content-Type", file.MediaType)
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("X-Accel-Redirect", file.InternalRedirect)
	c.Status(http.StatusOK)
}
