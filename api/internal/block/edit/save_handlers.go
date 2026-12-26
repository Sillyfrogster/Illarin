package edit

import (
	"errors"
	"net/http"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

func (h *Handlers) SavePart(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	version, ok := api.DraftedChangesVersion(c)
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "saving a work")
	if !ok {
		return
	}
	var request SavePartRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send valid JSON with the content of the part.")
		return
	}
	candidate := &work.Candidate{Version: version}
	saved, err := h.parts.SavePart(c.Request.Context(), owner.ID, id, block.Role(c.Param("role")), PartUpdate{
		Content: request.Content, AllowedApps: request.AllowedApps,
		MakePromptsPublic: request.MakePromptsPublic != nil && *request.MakePromptsPublic,
	}, candidate)
	if page.CandidateResult(c, candidate, err) {
		return
	}
	var exposure private.ExposureRefusal
	if errors.As(err, &exposure) {
		c.JSON(http.StatusConflict, PromptsMadePublicRefusal{
			Error: "Saving this makes " + joinNames(exposure.Prompts) +
				" readable by anyone, and puts ordinary downloads back on the work.",
			Code:    PromptsMadePublicRefusalCodePromptsMadePublic,
			Prompts: exposure.Prompts,
		})
		return
	}
	switch {
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such work.")
	case errors.Is(err, block.ErrInvalid):
		api.Refuse(c, http.StatusBadRequest, err.Error())
	case errors.Is(err, work.ErrStorageCap):
		api.Refuse(c, http.StatusRequestEntityTooLarge, "Your account does not have enough storage left for this file.")
	case errors.Is(err, storage.ErrInsufficientSpace):
		api.Refuse(c, http.StatusServiceUnavailable, "Uploads are temporarily unavailable because storage is low.")
	case err != nil:
		api.Fail(c, err, "Could not save the part.")
	default:
		c.JSON(http.StatusOK, saved)
	}
}

func joinNames(names []string) string {
	switch len(names) {
	case 1:
		return names[0]
	default:
		return strings.Join(names[:len(names)-1], ", ") + " and " + names[len(names)-1]
	}
}
