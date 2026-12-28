package version

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

func (h *Handlers) PublishWorkVersion(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	draftedChangesVersion, ok := api.DraftedChangesVersion(c)
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "publishing a version")
	if !ok {
		return
	}
	var request WorkVersionRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send what to publish as JSON.")
		return
	}
	candidate := &work.Candidate{Version: draftedChangesVersion}
	recorded, items, err := h.versions.PublishVersion(c.Request.Context(), PublishRequest{
		OwnerID: owner.ID, WorkID: id, Summary: request.Summary,
		Notes: valueOrEmpty(request.Notes), VersionLabel: valueOrEmpty(request.VersionLabel),
		Notify: request.Notify == nil || *request.Notify,
	}, candidate)
	if page.CandidateResult(c, candidate, err) {
		return
	}
	switch {
	case errors.Is(err, ErrSummaryTooLong):
		api.Refuse(c, http.StatusBadRequest, "The short description, notes or version name is too long.")
	case errors.Is(err, work.ErrPublishFloor):
		notReady := page.PublishRefusalCodeNotReady
		c.JSON(http.StatusConflict, page.PublishRefusal{
			Error:     "This work is not ready to publish yet.",
			Code:      &notReady,
			Readiness: page.ToReadiness(items),
		})
	case errors.Is(err, ErrNothingToPublish):
		unchanged := page.PublishRefusalCodeNoChanges
		c.JSON(http.StatusConflict, page.PublishRefusal{
			Error: "Nothing has changed since the last version.", Code: &unchanged,
		})
	case errors.Is(err, work.ErrWorkIsDraft):
		c.JSON(http.StatusConflict, page.PublishRefusal{Error: "Publish this draft before publishing a version of it."})
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such work.")
	case err != nil:
		api.Fail(c, err, "The version wasn't published. Try again.")
	default:
		c.JSON(http.StatusOK, WorkVersion{
			Id: recorded.ID, Number: recorded.Number,
			RecordedAt: recorded.RecordedAt, VersionLabel: recorded.VersionLabel,
			Summary: recorded.Summary, Notes: recorded.Notes,
			ContentChanged: recorded.ContentChanged,
		})
	}
}

func valueOrEmpty(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
