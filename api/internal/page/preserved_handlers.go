package page

import (
	"errors"
	"net/http"
	"path"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/character"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

func (h *Handlers) ListPreservedData(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "reading preserved data")
	if !ok {
		return
	}
	found, err := h.works.PreservedData(c.Request.Context(), owner.ID, id)
	switch {
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such work.")
	case err != nil:
		api.Fail(c, err, "The extra details didn't load. Try again.")
	default:
		served := make([]PreservedData, 0, len(found))
		for _, namespace := range found {
			label := format.PreservedLabel(namespace.Name)
			if file, archived := character.ArchivedMemberName(namespace.Name); archived {
				label = path.Base(file)
			}
			one := PreservedData{Name: namespace.Name, Label: label, Bytes: namespace.Bytes}
			for _, text := range namespace.LooseTexts {
				one.Texts = append(one.Texts, LooseText{
					Label: text.Role.Label(), Name: text.Name, Role: string(text.Role), Text: text.Text,
				})
			}
			if picture := namespace.Picture; picture != nil {
				if picture.Name != "" {
					one.Label = picture.Name
				}
				one.Picture = &PreservedPicture{
					Digest: picture.Digest, Width: picture.Width, Height: picture.Height, MediaId: picture.MediaID,
				}
			}
			served = append(served, one)
		}
		c.JSON(http.StatusOK, served)
	}
}

func (h *Handlers) DeletePreservedData(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	namespace := strings.TrimPrefix(c.Param("namespace"), "/")
	version, ok := api.DraftedChangesVersion(c)
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "deleting preserved data")
	if !ok {
		return
	}
	candidate := &work.Candidate{Version: version}
	err := h.works.DeletePreservedData(
		c.Request.Context(), owner.ID, id, namespace, candidate)
	if CandidateResult(c, candidate, err) {
		return
	}
	switch {
	case errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "This work preserves no such data.")
	case err != nil:
		api.Fail(c, err, "The extra details weren't deleted. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}
