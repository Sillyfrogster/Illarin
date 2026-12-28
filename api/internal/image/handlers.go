package image

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/outside"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

func (h *Handlers) AddMedia(c *gin.Context) {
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
		upload.RefuseFile(c, api.FormRefusal{
			Reason: "send the image as form data, with a metadata part and a file part",
			Cause:  err,
		}, h.maxUploadBytes)
		return
	}
	metadata, err := readMediaMetadata(parts)
	if err != nil {
		upload.RefuseFile(c, err, h.maxUploadBytes)
		return
	}
	file, err := api.NextPart(parts, api.FilePart)
	if err != nil {
		upload.RefuseFile(c, err, h.maxUploadBytes)
		return
	}
	limitedFile := http.MaxBytesReader(c.Writer, file, h.maxUploadBytes)
	defer limitedFile.Close()
	candidate := &work.Candidate{Version: version}
	added, err := h.works.AddMedia(c.Request.Context(), work.AddMediaInput{
		OwnerID: owner.ID,
		WorkID:  id,
		Role:    work.MediaRole(metadata.Role),
		File:    limitedFile,
	}, candidate)
	if page.CandidateResult(c, candidate, err) {
		return
	}
	if errors.Is(err, work.ErrMediaNotFound) || errors.Is(err, work.ErrNotFound) {
		api.Refuse(c, http.StatusNotFound, "no such work")
		return
	}
	if err != nil {
		upload.RefuseFile(c, err, h.maxUploadBytes)
		return
	}
	c.JSON(http.StatusCreated, toAPIMedia(added))
}

func (h *Handlers) RemoveDisplayCover(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	version, ok := api.DraftedChangesVersion(c)
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "removing a display cover")
	if !ok {
		return
	}
	candidate := &work.Candidate{Version: version}
	err := h.works.RemoveDisplayCover(c.Request.Context(), owner.ID, id, candidate)
	switch {
	case page.CandidateResult(c, candidate, err):
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such work.")
	case err != nil:
		api.Fail(c, err, "Your display cover wasn't removed. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}

// CopyPicture hands a picture on another site to the browser, which can't read it from there itself
func (h *Handlers) CopyPicture(c *gin.Context) {
	if _, ok := api.Verified(c, "adding pictures"); !ok {
		return
	}
	var request CopyPictureRequest
	if err := api.DecodeOneJSON(http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10), &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the picture's address.")
		return
	}
	picture, kind, err := h.outside.Read(c.Request.Context(), request.Address, h.maxUploadBytes)
	switch {
	case errors.Is(err, outside.ErrTooLarge):
		api.Refuse(c, http.StatusRequestEntityTooLarge, "That picture is larger than Illarin accepts.")
	case errors.Is(err, outside.ErrNotAPicture):
		api.Refuse(c, http.StatusBadRequest, "There is no picture at that address.")
	case err != nil:
		api.Refuse(c, http.StatusBadGateway, "The other site didn't hand over the picture.")
	default:
		c.Header("Cache-Control", "private, no-store")
		c.Header("Content-Disposition", "attachment")
		c.Header("X-Content-Type-Options", "nosniff")
		c.Data(http.StatusOK, kind, picture)
	}
}

func (h *Handlers) ListMedia(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	viewerID, ok := api.ViewerID(c)
	if !ok {
		return
	}
	found, err := h.works.ListMedia(c.Request.Context(), id, viewerID)
	if errors.Is(err, work.ErrNotFound) {
		api.Refuse(c, http.StatusNotFound, "no such work")
		return
	}
	if err != nil {
		api.Fail(c, err, "The pictures didn't load. Try again.")
		return
	}
	items := make([]Media, 0, len(found))
	for _, item := range found {
		items = append(items, toAPIMedia(item))
	}
	c.JSON(http.StatusOK, MediaList{Items: items})
}
