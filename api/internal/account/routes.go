package account

import (
	"context"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/limit"
	"github.com/google/uuid"
)

// Writers says whether an account's writer switch is on
type Writers interface {
	IsWriter(ctx context.Context, accountID uuid.UUID) (bool, error)
}

type Handlers struct {
	accounts *Service
	blog     Writers
	limits   *limit.Service
}

func NewHandlers(accounts *Service, posts Writers, limits *limit.Service) *Handlers {
	return &Handlers{accounts: accounts, blog: posts, limits: limits}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodPost, "/v1/auth/sign-up", d.JSON, h.SignUp)
	routes.Handle(http.MethodPost, "/v1/auth/sign-in", d.JSON, h.SignIn)
	routes.Handle(http.MethodPost, "/v1/auth/second-step", d.JSON, h.FinishSecondStep)
	routes.Handle(http.MethodGet, "/v1/auth/discord", d.JSON, h.BeginDiscord)
	routes.Handle(http.MethodGet, "/v1/auth/discord/callback", d.JSON, h.CompleteDiscord)
	routes.Handle(http.MethodPost, "/v1/auth/sign-out", d.JSON, h.SignOut)
	routes.Handle(http.MethodGet, "/v1/auth/session", d.JSON, h.GetSession)
	routes.Handle(http.MethodPost, "/v1/auth/verify-email", d.JSON, h.VerifyEmail)
	routes.Handle(http.MethodPost, "/v1/auth/password-reset", d.JSON, h.RequestPasswordReset)
	routes.Handle(http.MethodPost, "/v1/auth/password-reset/complete", d.JSON, h.CompletePasswordReset)
	routes.Handle(http.MethodDelete, "/v1/account/discord", d.JSON, h.DetachDiscord)
	routes.Handle(http.MethodPatch, "/v1/account/email", d.JSON, h.ChangeEmail)
	routes.Handle(http.MethodPatch, "/v1/account/handle", d.JSON, h.RenameHandle)
	routes.Handle(http.MethodPut, "/v1/account/password", d.JSON, h.SetPassword)
	routes.Handle(http.MethodPut, "/v1/account/nsfw-preference", d.JSON, h.SetNsfwPreference)
	routes.Handle(http.MethodPut, "/v1/account/app-preference", d.JSON, h.SetAppPreference)
	routes.Handle(http.MethodGet, "/v1/account/preferences", d.JSON, h.GetPreferences)
	routes.Handle(http.MethodGet, "/v1/account/security", d.JSON, h.GetSecurity)
	routes.Handle(http.MethodDelete, "/v1/account/devices", d.JSON, h.SignOutOthers)
	routes.Handle(http.MethodDelete, "/v1/account/devices/:id", d.JSON, h.SignOutDevice)
	routes.Handle(http.MethodPost, "/v1/account/two-step", d.JSON, h.BeginTwoStep)
	routes.Handle(http.MethodPut, "/v1/account/two-step", d.JSON, h.TurnOnTwoStep)
	routes.Handle(http.MethodDelete, "/v1/account/two-step", d.JSON, h.TurnOffTwoStep)
	routes.Handle(http.MethodPost, "/v1/account/two-step/codes", d.JSON, h.NewBackupCodes)
	routes.Handle(http.MethodPost, "/v1/account/closing", d.JSON, h.CloseAccount)
	routes.Handle(http.MethodDelete, "/v1/account/closing", d.JSON, h.KeepAccount)
	routes.Handle(http.MethodPut, "/v1/account/age", d.JSON, h.AnswerAge)
	registerAliases(routes, h)
}
