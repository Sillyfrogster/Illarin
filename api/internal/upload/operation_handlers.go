package upload

import (
	"errors"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func (h *Handlers) CreateWork(c *gin.Context) {
	owner, ok := api.Verified(c, "uploading")
	if !ok {
		return
	}
	parts, err := c.Request.MultipartReader()
	if err != nil {
		RefuseFile(c, api.FormRefusal{
			Reason: "send the work as form data, with a metadata part and a file part",
			Cause:  err,
		}, h.maxUploadBytes)
		return
	}

	metadata, err := readMetadata(parts)
	if err != nil {
		RefuseFile(c, err, h.maxUploadBytes)
		return
	}
	file, err := api.NextPart(parts, api.FilePart)
	if err != nil {
		RefuseFile(c, err, h.maxUploadBytes)
		return
	}
	if !metadata.Confirmed {
		RefuseFile(c, api.FormRefusal{Reason: "confirm the details before uploading"}, h.maxUploadBytes)
		return
	}
	limit, err := h.uploadLimit(c, owner.ID, file.FileName())
	if err != nil {
		RefuseFile(c, err, limit)
		return
	}
	limitedFile := http.MaxBytesReader(c.Writer, file, limit)
	defer limitedFile.Close()

	operation, err := h.uploads.AcceptUpload(
		c.Request.Context(), uploadInput(metadata, file.FileName(), limitedFile, owner.ID),
	)
	if errors.Is(err, storage.ErrTombstoned) {
		api.Refuse(c, http.StatusUnprocessableEntity, "This file can't be used.")
		return
	}
	if err != nil {
		RefuseFile(c, err, limit)
		return
	}

	location := "/v1/uploads/" + operation.ID.String()
	c.Header("Location", location)
	c.JSON(http.StatusAccepted, toAPIUpload(operation))
}

func (h *Handlers) AddWorkOriginalFile(c *gin.Context) {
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

	parts, err := c.Request.MultipartReader()
	if err != nil {
		RefuseFile(c, api.FormRefusal{
			Reason: "send the original file as form data, with a file part",
			Cause:  err,
		}, h.maxUploadBytes)
		return
	}
	file, err := api.NextPart(parts, api.FilePart)
	if err != nil {
		RefuseFile(c, err, h.maxUploadBytes)
		return
	}
	limit, err := h.uploadLimit(c, owner.ID, file.FileName())
	if err != nil {
		RefuseFile(c, err, limit)
		return
	}
	limitedFile := http.MaxBytesReader(c.Writer, file, limit)
	defer limitedFile.Close()

	candidate := &work.Candidate{Version: version}
	operation, err := h.uploads.AcceptOriginalFile(c.Request.Context(), OriginalFileInput{
		OwnerID:  owner.ID,
		WorkID:   id,
		Filename: file.FileName(),
		File:     limitedFile,
	}, candidate)
	if page.CandidateResult(c, candidate, err) {
		return
	}
	switch {
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "no such work")
		return
	case errors.Is(err, storage.ErrTombstoned):
		api.Refuse(c, http.StatusUnprocessableEntity, "This file can't be used.")
		return
	case err != nil:
		RefuseFile(c, err, limit)
		return
	}

	location := "/v1/uploads/" + operation.ID.String()
	c.Header("Location", location)
	c.JSON(http.StatusAccepted, toAPIUpload(operation))
}

// only character archives may fill the storage that is left
func (h *Handlers) uploadLimit(c *gin.Context, ownerID uuid.UUID, filename string) (int64, error) {
	if !strings.EqualFold(filepath.Ext(filename), ".charx") {
		return h.maxUploadBytes, nil
	}
	left, err := h.uploads.works.StorageLeft(c.Request.Context(), ownerID)
	if err != nil {
		return 0, err
	}
	if c.Request.ContentLength > left {
		return left, work.ErrStorageCap
	}
	return left, nil
}

func (h *Handlers) GetWorkReplacement(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "uploading")
	if !ok {
		return
	}
	operation, err := h.uploads.ReviewedReplacement(c.Request.Context(), owner.ID, id)
	if errors.Is(err, ErrUploadNotFound) {
		c.JSON(http.StatusOK, nil)
		return
	}
	if err != nil {
		api.Fail(c, err, "The new file didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, toAPIUpload(operation))
}

func (h *Handlers) AcceptWorkOriginalFile(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	operationID, ok := api.PathID(c, "operationId")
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
	var body ReplacementAcceptance
	if err := c.ShouldBindJSON(&body); err != nil {
		RefuseFile(c, api.FormRefusal{Reason: "send the replacement decisions as JSON", Cause: err}, h.maxUploadBytes)
		return
	}
	decisions := make(map[string]string, len(body.Unrepresentable))
	for role, decision := range body.Unrepresentable {
		decisions[role] = string(decision)
	}
	candidate := &work.Candidate{Version: version}
	operation, err := h.uploads.AcceptReplacement(c.Request.Context(), owner.ID, id, operationID, candidate, decisions, body.MakePromptsPublic != nil && *body.MakePromptsPublic)
	if page.CandidateResult(c, candidate, err) {
		return
	}
	var exposure private.ExposureRefusal
	if errors.As(err, &exposure) {
		c.JSON(http.StatusConflict, page.PromptsMadePublicRefusal{
			Error:   "This file makes private prompts public once you publish. Confirm that visitors may read them.",
			Code:    page.PromptsMadePublicRefusalCodePromptsMadePublic,
			Prompts: exposure.Prompts,
		})
		return
	}
	if errors.Is(err, ErrUploadNotFound) || errors.Is(err, work.ErrNotFound) {
		api.Refuse(c, http.StatusNotFound, "no reviewed replacement")
		return
	}
	if errors.Is(err, ErrReplacementDecision) {
		api.Refuse(c, http.StatusUnprocessableEntity, err.Error())
		return
	}
	if _, why, classified := format.Explain(err); classified {
		api.Refuse(c, http.StatusUnprocessableEntity, why)
		return
	}
	if err != nil {
		api.Fail(c, err, "The new file wasn't used. Try again.")
		return
	}
	c.JSON(http.StatusOK, toAPIUpload(operation))
}

func (h *Handlers) CancelWorkOriginalFile(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	operationID, ok := api.PathID(c, "operationId")
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "uploading")
	if !ok {
		return
	}
	err := h.uploads.CancelReplacement(c.Request.Context(), owner.ID, id, operationID)
	if errors.Is(err, ErrUploadNotFound) {
		api.Refuse(c, http.StatusNotFound, "no reviewed replacement")
		return
	}
	if err != nil {
		api.Fail(c, err, "The new file wasn't discarded. Try again.")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) GetUpload(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "uploading")
	if !ok {
		return
	}
	operation, err := h.uploads.GetUpload(c.Request.Context(), owner.ID, id)
	if errors.Is(err, ErrUploadNotFound) {
		api.Refuse(c, http.StatusNotFound, "no such upload operation")
		return
	}
	if err != nil {
		api.Fail(c, err, "The upload didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, toAPIUpload(operation))
}

func toAPIUpload(operation Operation) gin.H {
	response := gin.H{
		"id":     operation.ID,
		"status": operation.Status,
		"url":    "/v1/uploads/" + operation.ID.String(),
		"work":   uploadWork(operation.Work),
	}
	if operation.Failure != nil {
		response["failure"] = gin.H{
			"reason":  operation.Failure.Reason,
			"message": operation.Failure.Message,
		}
	}
	if operation.Preview != nil {
		response["preview"] = gin.H{
			"format": operation.Preview.Format, "groups": operation.Preview.Groups,
			"conflicts":       nonNilStrings(operation.Preview.Conflicts),
			"unrepresentable": nonNilStrings(operation.Preview.Unrepresentable),
			"missingWording":  nonNilStrings(operation.Preview.MissingWording),
			"privatePrompts":  operation.Preview.PrivatePrompts,
		}
	}
	return response
}

func nonNilStrings(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func uploadWork(a *work.Work) *Work {
	if a == nil {
		return nil
	}
	converted := toAPI(*a)
	return &converted
}

func toAPI(a work.Work) Work {
	return Work{
		Id: a.ID, Type: a.Type, Format: a.Format,
		Name: a.Name, Blurb: a.Blurb, Tags: a.Tags, IsNsfw: a.IsNSFW,
		Visibility: WorkVisibility(a.Visibility), CreatedAt: a.CreatedAt,
	}
}
