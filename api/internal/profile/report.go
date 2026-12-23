package profile

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
)

func (h *Handlers) Report(c *gin.Context) {
	reporter, ok := api.SignedIn(c, "reporting a profile")
	if !ok {
		return
	}
	var request ReportRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the reason and note as JSON.")
		return
	}
	err := h.accounts.ReportProfile(c.Request.Context(), reporter.ID, c.Param("handle"), request.Reason, request.Note)
	var field account.FieldError
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.As(err, &field):
		api.RefuseField(c, http.StatusBadRequest, field.Field, field.Message)
	case errors.Is(err, account.ErrProfileNotFound):
		api.Refuse(c, http.StatusNotFound, "No such profile.")
	case errors.Is(err, account.ErrOwnProfile):
		api.Refuse(c, http.StatusForbidden, "You cannot report your own profile.")
	case errors.Is(err, account.ErrTooManyReports):
		api.Refuse(c, http.StatusTooManyRequests, "You have sent 20 reports in the last hour. Try again in an hour.")
	default:
		api.Refuse(c, http.StatusInternalServerError, "Illarin could not send your report. Try again.")
	}
}
