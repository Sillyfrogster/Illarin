package version

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

func (h *Handlers) ListWorkVersions(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	viewerID, ok := api.ViewerID(c)
	if !ok {
		return
	}
	history, err := h.versions.VersionHistory(c.Request.Context(), id, viewerID)
	if errors.Is(err, work.ErrNotFound) {
		api.Refuse(c, http.StatusNotFound, "No such work.")
		return
	}
	if err != nil {
		api.Fail(c, err, "The version history didn't load. Try again.")
		return
	}
	items := make([]page.RecordedVersion, 0, len(history))
	for _, recorded := range history {
		items = append(items, page.ToRecordedVersion(recorded))
	}
	c.JSON(http.StatusOK, RecordedVersionList{Items: items})
}

func (h *Handlers) RestoreWorkVersion(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	number, ok := api.PathNumber(c, "number")
	if !ok {
		return
	}
	draftedChangesVersion, ok := api.DraftedChangesVersion(c)
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "restoring a version")
	if !ok {
		return
	}
	candidate := &work.Candidate{Version: draftedChangesVersion}
	err := h.versions.RestoreVersion(c.Request.Context(), owner.ID, id, number, candidate)
	if page.CandidateResult(c, candidate, err) {
		return
	}
	switch {
	case errors.Is(err, part.ErrInvalid):
		c.JSON(http.StatusConflict, gin.H{
			"error": "This version no longer forms a valid drafted changes.",
			"code":  "invalid_recorded_version",
		})
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such version.")
	case err != nil:
		api.Fail(c, err, "The version wasn't restored. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}

func (h *Handlers) CorrectWorkVersionNotes(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	number, ok := api.PathNumber(c, "number")
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "correcting version notes")
	if !ok {
		return
	}
	var request WorkVersionNotesRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the corrected notes as JSON.")
		return
	}
	err := h.versions.CorrectVersionNotes(c.Request.Context(), owner.ID, id, number,
		request.Summary, valueOrEmpty(request.Notes))
	switch {
	case errors.Is(err, ErrSummaryTooLong):
		api.Refuse(c, http.StatusBadRequest, "The short description or notes are too long.")
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such version.")
	case errors.Is(err, work.ErrWorkFrozen):
		api.Refuse(c, http.StatusConflict, "This work is frozen while it is taken down.")
	case err != nil:
		api.Fail(c, err, "Your notes weren't saved. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}

func (h *Handlers) WithdrawWorkVersion(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	number, ok := api.PathNumber(c, "number")
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "withdrawing a version")
	if !ok {
		return
	}
	var request WorkVersionWithdrawalRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send a public withdrawal explanation.")
		return
	}
	err := h.versions.WithdrawVersion(c.Request.Context(), owner.ID, id, number, request.Explanation)
	switch {
	case errors.Is(err, ErrWithdrawalExplanationRequired):
		api.Refuse(c, http.StatusBadRequest, "Explain why this version was withdrawn.")
	case errors.Is(err, ErrWithdrawalExplanationTooLong):
		api.Refuse(c, http.StatusBadRequest, "Keep the explanation under 1,000 characters.")
	case errors.Is(err, ErrCurrentVersionWithdrawal):
		api.Refuse(c, http.StatusConflict, "Publish a new version before withdrawing this one.")
	case errors.Is(err, ErrVersionAlreadyWithdrawn):
		api.Refuse(c, http.StatusConflict, "This version is already withdrawn.")
	case errors.Is(err, work.ErrWorkFrozen):
		api.Refuse(c, http.StatusConflict, "This work is frozen while it is taken down.")
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such version.")
	case err != nil:
		api.Fail(c, err, "The version wasn't withdrawn. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}

func (h *Handlers) DiscardDraftedChanges(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	stamp, ok := api.DraftedChangesVersion(c)
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "discarding changes")
	if !ok {
		return
	}
	candidate := &work.Candidate{Version: stamp}
	err := h.versions.DiscardChanges(c.Request.Context(), owner.ID, id, candidate)
	if page.CandidateResult(c, candidate, err) {
		return
	}
	switch {
	case errors.Is(err, work.ErrWorkIsDraft):
		api.Refuse(c, http.StatusConflict, "This work was never published, so delete the draft instead.")
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such work.")
	case err != nil:
		api.Fail(c, err, "Your changes weren't discarded. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}
