package staff

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/limit"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/gin-gonic/gin"
)

type Handlers struct {
	staff    *Service
	accounts *account.Service
	alerts   *alert.Service
	limits   *limit.Service
	files    *storage.Cleanup
}

func NewHandlers(staff *Service, accounts *account.Service, alerts *alert.Service, limits *limit.Service) *Handlers {
	return &Handlers{
		staff: staff, accounts: accounts, alerts: alerts, limits: limits,
		files: storage.NewCleanup(staff.pool, staff.works.Store()),
	}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodDelete, "/v1/profiles/:handle/restricted", d.JSON, h.RestoreProfile)
	routes.Handle(http.MethodGet, "/v1/profiles/:handle/restricted", d.JSON, h.GetRestrictedProfile)
	routes.Handle(http.MethodPut, "/v1/profiles/:handle/restricted", d.JSON, h.RestrictProfile)
	routes.Handle(http.MethodDelete, "/v1/works/:id/takedown", d.JSON, h.LiftTakedown)
	routes.Handle(http.MethodPut, "/v1/works/:id/takedown", d.JSON, h.TakeDownWork)
	routes.Handle(http.MethodPut, "/v1/works/:id/takedown/final", d.JSON, h.KeepDown)
	routes.Handle(http.MethodPost, "/v1/works/:id/takedown/again", d.JSON, h.AskAgain)
	routes.Handle(http.MethodPut, "/v1/works/:id/adult", d.JSON, h.MarkAdult)
	routes.Handle(http.MethodDelete, "/v1/works/:id/adult", d.JSON, h.UnmarkAdult)
	routes.Handle(http.MethodPost, "/v1/works/:id/reports", d.JSON, h.ReportWork)
	routes.Handle(http.MethodPut, "/v1/setups/:id/takedown", d.JSON, h.TakeDownSetup)
	routes.Handle(http.MethodDelete, "/v1/setups/:id/takedown", d.JSON, h.LiftSetupTakedown)
	routes.Handle(http.MethodPut, "/v1/setups/:id/takedown/final", d.JSON, h.KeepSetupDown)
	routes.Handle(http.MethodPost, "/v1/setups/:id/takedown/again", d.JSON, h.AskAboutSetup)
	routes.Handle(http.MethodPost, "/v1/setups/:id/reports", d.JSON, h.ReportSetup)
	routes.Handle(http.MethodPost, "/v1/profiles/:handle/reports", d.JSON, h.ReportProfile)
	routes.Handle(http.MethodGet, "/v1/staff/cases", d.JSON, h.GetCases)
	routes.Handle(http.MethodGet, "/v1/staff/cases/:id", d.JSON, h.GetCase)
	routes.Handle(http.MethodPut, "/v1/staff/cases/:id/cleared", d.JSON, h.ClearCase)
	routes.Handle(http.MethodPut, "/v1/staff/cases/:id/passed", d.JSON, h.PassCaseOn)
	routes.Handle(http.MethodGet, "/v1/staff/takedowns", d.JSON, h.GetTakedowns)
	routes.Handle(http.MethodGet, "/v1/staff/works/:id/file", d.JSON, h.GetFile)
	routes.Handle(http.MethodGet, "/v1/staff/works/:id/shared", d.JSON, h.GetSharedFiles)
	routes.Handle(http.MethodDelete, "/v1/staff/works/:id", d.Upload, h.EraseWork)
	routes.Handle(http.MethodGet, "/v1/staff/people", d.JSON, h.GetPeople)
	routes.Handle(http.MethodGet, "/v1/staff/people/:handle", d.JSON, h.GetPerson)
	routes.Handle(http.MethodDelete, "/v1/staff/people/:handle/two-step", d.JSON, h.TurnOffTwoStep)
	routes.Handle(http.MethodPut, "/v1/staff/people/:handle/suspension", d.JSON, h.SuspendAccount)
	routes.Handle(http.MethodDelete, "/v1/staff/people/:handle/suspension", d.JSON, h.EndSuspension)
	routes.Handle(http.MethodPut, "/v1/staff/people/:handle/closing", d.JSON, h.CloseAccount)
	routes.Handle(http.MethodDelete, "/v1/staff/people/:handle/closing", d.JSON, h.ReopenAccount)
	routes.Handle(http.MethodPut, "/v1/staff/people/:handle/moderator", d.JSON, h.changeRole(addModerator))
	routes.Handle(http.MethodDelete, "/v1/staff/people/:handle/moderator", d.JSON, h.changeRole(removeModerator))
	routes.Handle(http.MethodPut, "/v1/staff/people/:handle/admin", d.JSON, h.changeRole(addAdmin))
	routes.Handle(http.MethodDelete, "/v1/staff/people/:handle/admin", d.JSON, h.changeRole(removeAdmin))
	routes.Handle(http.MethodGet, "/v1/staff/support", d.JSON, h.GetSupport)
	routes.Handle(http.MethodPut, "/v1/staff/people/:handle/support", d.JSON, h.GiveSupport)
	routes.Handle(http.MethodDelete, "/v1/staff/people/:handle/support", d.JSON, h.EndSupport)
	routes.Handle(http.MethodGet, "/v1/staff/team", d.JSON, h.GetTeam)
	routes.Handle(http.MethodPut, "/v1/staff/alerts/:kind/:via", d.JSON, h.SetAlerts)
	routes.Handle(http.MethodPost, "/v1/staff/alerts/:kind/:via/test", d.JSON, h.TestAlerts)
	routes.Handle(http.MethodGet, "/v1/staff/record", d.JSON, h.GetRecord)
	routes.Handle(http.MethodGet, "/v1/staff/report", d.JSON, h.GetReport)
	routes.Handle(http.MethodGet, "/v1/takedowns/place", d.JSON, h.FindPlace)
	routes.Handle(http.MethodPost, "/v1/takedowns", d.JSON, h.SendRequest)
	routes.Handle(http.MethodGet, "/v1/takedowns/:number", d.JSON, h.GetOwnRequest)
	routes.Handle(http.MethodDelete, "/v1/takedowns/:number", d.JSON, h.TakeBackRequest)
	routes.Handle(http.MethodPost, "/v1/takedowns/:number/answer", d.JSON, h.AnswerStaff)
	routes.Handle(http.MethodPost, "/v1/takedowns/:number/court", d.JSON, h.SendCourtCase)
	routes.Handle(http.MethodGet, "/v1/works/:id/claim", d.JSON, h.GetClaim)
	routes.Handle(http.MethodPost, "/v1/works/:id/claim/dispute", d.JSON, h.DisputeClaim)
	routes.Handle(http.MethodGet, "/v1/staff/requests", d.JSON, h.GetRequests)
	routes.Handle(http.MethodPut, "/v1/staff/requests/:number/down", d.JSON, h.TakeDownRequested)
	routes.Handle(http.MethodPut, "/v1/staff/requests/:number/refused", d.JSON, h.RefuseRequest)
	routes.Handle(http.MethodPut, "/v1/staff/requests/:number/asked", d.JSON, h.AskSender)
	routes.Handle(http.MethodPut, "/v1/staff/requests/:number/passed", d.JSON, h.PassRequestOn)
	routes.Handle(http.MethodPut, "/v1/staff/requests/:number/court", d.JSON, h.CheckCourtCase)
	routes.Handle(http.MethodPost, "/v1/visits", d.JSON, h.RecordVisit)
}

func (h *Handlers) GetReport(c *gin.Context) {
	if _, ok := api.Staff(c, "read the report"); !ok {
		return
	}
	days, err := strconv.Atoi(c.DefaultQuery("days", "30"))
	if err != nil || !slices.Contains(ReportLengths, days) {
		api.Refuse(c, http.StatusBadRequest, "Ask for 7, 30 or 90 days.")
		return
	}
	report, err := h.staff.Report(c.Request.Context(), time.Now(), days)
	if err != nil {
		api.Fail(c, err, "The report didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, report)
}

func (h *Handlers) GetRestrictedProfile(c *gin.Context) {
	handle := c.Param("handle")
	if _, ok := api.Admin(c, "read why a profile is restricted"); !ok {
		return
	}
	found, err := h.staff.RestrictedProfile(c.Request.Context(), handle)
	if err != nil {
		restrictedProfileError(c, err)
		return
	}
	c.JSON(http.StatusOK, toAPIRestrictedProfile(found))
}

func (h *Handlers) RestrictProfile(c *gin.Context) {
	handle := c.Param("handle")
	admin, ok := api.Admin(c, "restrict a profile")
	if !ok {
		return
	}
	var request RestrictProfileRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the audit reason as JSON.")
		return
	}
	restricted, err := h.staff.RestrictProfile(c.Request.Context(), admin, handle, request.Reason)
	if err != nil {
		restrictedProfileError(c, err)
		return
	}
	c.JSON(http.StatusOK, toAPIRestrictedProfile(restricted))
}

func (h *Handlers) RestoreProfile(c *gin.Context) {
	handle := c.Param("handle")
	admin, ok := api.Admin(c, "restore a profile")
	if !ok {
		return
	}
	if err := h.staff.RestoreProfile(c.Request.Context(), admin, handle); err != nil {
		restrictedProfileError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func restrictedProfileError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, ErrInvalidReason):
		api.RefuseField(c, http.StatusBadRequest, "reason", reasonNeeded)
	case errors.Is(err, ErrProfileNotFound):
		api.Refuse(c, http.StatusNotFound, "No such profile.")
	case errors.Is(err, ErrNotRestricted):
		api.Refuse(c, http.StatusNotFound, "That profile is not restricted.")
	default:
		api.Fail(c, err, "That didn't change whether the profile is restricted. Try again.")
	}
}

func toAPIRestrictedProfile(found Restricted) RestrictedProfile {
	restricted := RestrictedProfile{Reason: found.Reason, RestrictedAt: found.RestrictedAt}
	if found.RestrictedBy != "" {
		actor := found.RestrictedBy
		restricted.RestrictedBy = &actor
	}
	return restricted
}
