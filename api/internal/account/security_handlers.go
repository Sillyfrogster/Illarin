package account

import (
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func (h *Handlers) GetSecurity(c *gin.Context) {
	current, ok := api.SignedIn(c, "opening your account settings")
	if !ok {
		return
	}
	security, err := h.accounts.Security(c.Request.Context(), current.ID, api.SessionToken(c))
	if err != nil {
		api.Fail(c, err, "Your account settings didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, security)
}

func (h *Handlers) SignOutOthers(c *gin.Context) {
	current, ok := api.SignedIn(c, "signing out other devices")
	if !ok {
		return
	}
	if err := h.accounts.SignOutOthers(c.Request.Context(), current.ID, api.SessionToken(c)); err != nil {
		api.Fail(c, err, "Your other devices weren't signed out. Try again.")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) SignOutDevice(c *gin.Context) {
	current, ok := api.SignedIn(c, "signing out a device")
	if !ok {
		return
	}
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		api.Refuse(c, http.StatusNotFound, "That device is already signed out.")
		return
	}
	err = h.accounts.SignOutDevice(c.Request.Context(), current.ID, id)
	switch {
	case errors.Is(err, ErrDeviceNotFound):
		api.Refuse(c, http.StatusNotFound, "That device is already signed out.")
	case err != nil:
		api.Fail(c, err, "That device wasn't signed out. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}

func (h *Handlers) BeginTwoStep(c *gin.Context) {
	current, ok := api.Verified(c, "setting up two-step sign-in")
	if !ok {
		return
	}
	setup, err := h.accounts.BeginTwoStep(c.Request.Context(), current.ID)
	if refuseCode(c, err) {
		return
	}
	c.JSON(http.StatusOK, TwoStepSetupAnswer{Key: setup.Key, QrPath: setup.QRPath, QrSize: setup.QRSize})
}

func (h *Handlers) TurnOnTwoStep(c *gin.Context) {
	h.withCode(c, func(current api.Account, code string) {
		codes, err := h.accounts.TurnOnTwoStep(c.Request.Context(), current.ID, code)
		if refuseCode(c, err) {
			return
		}
		c.JSON(http.StatusOK, BackupCodes{Codes: codes})
	})
}

func (h *Handlers) TurnOffTwoStep(c *gin.Context) {
	h.withCode(c, func(current api.Account, code string) {
		if refuseCode(c, h.accounts.TurnOffTwoStep(c.Request.Context(), current.ID, code)) {
			return
		}
		c.Status(http.StatusNoContent)
	})
}

func (h *Handlers) NewBackupCodes(c *gin.Context) {
	h.withCode(c, func(current api.Account, code string) {
		codes, err := h.accounts.NewBackupCodes(c.Request.Context(), current.ID, code)
		if refuseCode(c, err) {
			return
		}
		c.JSON(http.StatusOK, BackupCodes{Codes: codes})
	})
}

func (h *Handlers) withCode(c *gin.Context, then func(current api.Account, code string)) {
	current, ok := api.SignedIn(c, "changing two-step sign-in")
	if !ok {
		return
	}
	var request CodeRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the code as JSON.")
		return
	}
	then(current, request.Code)
}

func (h *Handlers) CloseAccount(c *gin.Context) {
	current, ok := api.SignedInOrSuspended(c, "deleting your account")
	if !ok {
		return
	}
	var request CloseAccountRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the request as JSON.")
		return
	}
	_, err := h.accounts.Close(c.Request.Context(), current, request.Password)
	switch {
	case err == nil:
		api.ClearSession(c)
		c.Status(http.StatusNoContent)
	case refuseWait(c, err):
	case errors.Is(err, ErrCurrentPassword):
		api.RefuseField(c, http.StatusForbidden, "current", "That isn't your password.")
	case errors.Is(err, ErrStaffAccount):
		api.Refuse(c, http.StatusConflict, "Staff accounts can't be deleted. Ask an admin to remove your role first.")
	default:
		api.Fail(c, err, "Your account wasn't deleted. Try again.")
	}
}

func (h *Handlers) KeepAccount(c *gin.Context) {
	current, err := api.Current(c)
	if err != nil {
		api.Fail(c, err, "Your account wasn't restored. Try again.")
		return
	}
	if current == nil {
		api.Refuse(c, http.StatusUnauthorized, "Sign in to keep your account.")
		return
	}
	if current.Lock != nil && current.Lock.Closed {
		api.RefuseLocked(c, *current.Lock)
		return
	}
	err = h.accounts.Keep(c.Request.Context(), current.ID)
	if err != nil && !errors.Is(err, ErrNotClosing) {
		api.Fail(c, err, "Your account wasn't restored. Try again.")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) AnswerAge(c *gin.Context) {
	current, err := api.Current(c)
	if err != nil {
		api.Fail(c, err, "Your answer wasn't saved. Try again.")
		return
	}
	if current == nil {
		api.Refuse(c, http.StatusUnauthorized, "Sign in to answer.")
		return
	}
	if current.Lock != nil && current.Lock.Closed {
		api.RefuseLocked(c, *current.Lock)
		return
	}
	var request AgeRequest
	if err := c.ShouldBindJSON(&request); err != nil || request.Adult == nil {
		api.Refuse(c, http.StatusBadRequest, "Send the answer as JSON.")
		return
	}
	if *request.Adult {
		err = h.accounts.ConfirmAge(c.Request.Context(), current.ID)
	} else {
		err = h.accounts.CloseUnderage(c.Request.Context(), *current)
	}
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.Is(err, ErrStaffAccount):
		api.Refuse(c, http.StatusConflict, "Staff accounts can't be deleted. Ask an admin to remove your role first.")
	case errors.Is(err, ErrAdult):
		api.Refuse(c, http.StatusConflict, "You already said you're 18 or older. You can delete your account in Settings.")
	default:
		api.Fail(c, err, "Your answer wasn't saved. Try again.")
	}
}
