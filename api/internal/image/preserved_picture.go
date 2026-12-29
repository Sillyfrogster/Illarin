package image

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

func (h *Handlers) GetPreservedPicture(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "reading preserved data")
	if !ok {
		return
	}
	thumb, err := h.works.PreservedPictureThumb(c.Request.Context(), owner.ID, id, c.Query("name"))
	switch {
	case errors.Is(err, work.ErrMediaNotFound):
		api.Refuse(c, http.StatusNotFound, "No such picture.")
	case errors.Is(err, media.ErrUnsupportedImage), errors.Is(err, media.ErrImageTooLarge):
		api.Refuse(c, http.StatusUnprocessableEntity, "This picture doesn't open.")
	case err != nil:
		api.Fail(c, err, "The picture didn't load. Try again.")
	default:
		c.Header("Cache-Control", "private, max-age=86400")
		c.Data(http.StatusOK, media.TypeOf(thumb), thumb)
	}
}

func (h *Handlers) AddPreservedPicture(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	version, ok := api.DraftedChangesVersion(c)
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "uploading")
	if !ok {
		return
	}
	candidate := &work.Candidate{Version: version}
	added, err := h.works.AddPreservedPicture(c.Request.Context(), owner.ID, id, c.Query("name"), candidate)
	switch {
	case page.CandidateResult(c, candidate, err):
	case errors.Is(err, work.ErrMediaNotFound), errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "This picture isn't in the file anymore.")
	case err != nil:
		upload.RefuseFile(c, err, h.maxUploadBytes)
	default:
		c.JSON(http.StatusCreated, toAPIMedia(added))
	}
}
