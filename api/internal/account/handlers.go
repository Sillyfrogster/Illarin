package account

import (
	"context"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/textproto"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	oauthStateCookieName  = "illarin_discord_state"
	oauthReturnCookieName = "illarin_discord_return"
	secondStepCookieName  = "illarin_second_step"
	knownCookieName       = "illarin_known"
	knownLifetime         = 365 * 24 * time.Hour

	accountSignUpLimit                = 20
	accountSignInLimit                = 50
	accountPasswordResetLimit         = 5
	accountPasswordResetCompleteLimit = 10
	accountEmailLimit                 = 10
)

func (h *Handlers) SignUp(c *gin.Context) {
	if !h.allowAccountAttempt(c, "account-sign-up", accountSignUpLimit, time.Hour) {
		return
	}
	var request SignUpRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send an email, password and handle as JSON.")
		return
	}

	input := SignUpInput{Email: request.Email, Password: request.Password, Handle: request.Handle, Device: device(c)}
	if request.App != nil {
		input.App = *request.App
	}
	if request.NsfwPreference != nil {
		input.NSFW = NSFWPreference(*request.NsfwPreference)
	}
	created, token, expires, err := h.accounts.SignUp(c.Request.Context(), input)
	if err != nil {
		h.accountError(c, err)
		return
	}
	api.SetSession(c, token, expires)
	h.remember(c, created)
	c.JSON(http.StatusCreated, toAPIAccount(created))
}

func (h *Handlers) SignIn(c *gin.Context) {
	if !h.allowAccountAttempt(c, "account-sign-in", accountSignInLimit, 15*time.Minute) {
		return
	}
	var request SignInRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusUnauthorized, "That email and password don't match.")
		return
	}
	known, _ := c.Cookie(knownCookieName)
	entry, err := h.accounts.SignIn(
		c.Request.Context(), request.Email, request.Password, known, device(c),
	)
	if errors.Is(err, ErrCredentials) {
		api.Refuse(c, http.StatusUnauthorized, "That email and password don't match.")
		return
	}
	if refuseWait(c, err) {
		return
	}
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "You weren't signed in. Try again.")
		return
	}
	h.enter(c, entry)
	if entry.SecondStep {
		c.JSON(http.StatusOK, SignInAnswer{SecondStep: true})
		return
	}
	signedIn := toAPIAccount(entry.Account)
	c.JSON(http.StatusOK, SignInAnswer{Account: &signedIn})
}

func (h *Handlers) FinishSecondStep(c *gin.Context) {
	if !h.allowAccountAttempt(c, "account-second-step", accountSignInLimit, 15*time.Minute) {
		return
	}
	var request CodeRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the code as JSON.")
		return
	}
	token, _ := c.Cookie(secondStepCookieName)
	entry, err := h.accounts.FinishSecondStep(c.Request.Context(), token, request.Code, device(c))
	if errors.Is(err, ErrSecondStepEnded) {
		api.ClearCookie(c, secondStepCookieName)
		api.Refuse(c, http.StatusGone, "This took too long. Sign in again.")
		return
	}
	if refuseCode(c, err) {
		return
	}
	api.ClearCookie(c, secondStepCookieName)
	h.enter(c, entry)
	c.JSON(http.StatusOK, toAPIAccount(entry.Account))
}

func (h *Handlers) enter(c *gin.Context, entry Entry) {
	if entry.SecondStep {
		api.SetCookie(c, secondStepCookieName, entry.Token, entry.Expires)
		return
	}
	api.SetSession(c, entry.Token, entry.Expires)
	h.remember(c, entry.Account)
}

func (h *Handlers) remember(c *gin.Context, current api.Account) {
	if current.Email == nil {
		return
	}
	if known := h.accounts.RememberBrowser(*current.Email); known != "" {
		api.SetCookie(c, knownCookieName, known, time.Now().Add(knownLifetime))
	}
}

func device(c *gin.Context) string { return deviceName(c.Request.UserAgent()) }

func refuseWait(c *gin.Context, err error) bool {
	var wait WaitError
	if !errors.As(err, &wait) {
		return false
	}
	seconds := int((wait.After + time.Second - 1) / time.Second)
	c.Header("Retry-After", strconv.Itoa(seconds))
	api.Refuse(c, http.StatusTooManyRequests, "Too many wrong tries.")
	return true
}

func refuseCode(c *gin.Context, err error) bool {
	switch {
	case err == nil:
		return false
	case refuseWait(c, err):
	case errors.Is(err, ErrCode):
		api.RefuseField(c, http.StatusBadRequest, "code", "That code isn't right. Try the newest one.")
	case errors.Is(err, ErrTwoStepOff):
		api.Refuse(c, http.StatusConflict, "Two-step sign-in isn't on.")
	case errors.Is(err, ErrTwoStepOn):
		api.Refuse(c, http.StatusConflict, "Two-step sign-in is already on.")
	default:
		api.Refuse(c, http.StatusInternalServerError, "That didn't work. Try again.")
	}
	return true
}

func (h *Handlers) BeginDiscord(c *gin.Context) {
	q := api.ReadQuery(c)
	params := BeginDiscordParams{
		Intent:   api.QueryText[BeginDiscordParamsIntent](q, "intent"),
		ReturnTo: api.QueryText[string](q, "returnTo"),
		App:      api.QueryText[string](q, "app"),
		Nsfw:     api.QueryText[string](q, "nsfw"),
	}
	if q.Refused(c) {
		return
	}
	intent := DiscordSignIn
	if params.Intent != nil && *params.Intent == BeginDiscordParamsIntentAttach {
		if locked(c) {
			return
		}
		intent = DiscordAttach
	}
	app, nsfw := "", NSFWPreference("")
	if params.App != nil {
		app = *params.App
	}
	if params.Nsfw != nil {
		nsfw = NSFWPreference(*params.Nsfw)
	}
	token := api.SessionToken(c)
	authorization, err := h.accounts.BeginDiscord(c.Request.Context(), token, intent, app, nsfw)
	var field FieldError
	if errors.As(err, &field) {
		api.Refuse(c, http.StatusBadRequest, field.Message)
		return
	}
	if errors.Is(err, ErrDiscordUnavailable) {
		api.Refuse(c, http.StatusServiceUnavailable, "Discord sign-in isn't available right now.")
		return
	}
	if errors.Is(err, ErrUnauthorized) {
		api.Refuse(c, http.StatusUnauthorized, "Sign in to connect Discord.")
		return
	}
	if errors.Is(err, ErrEmailUnverified) {
		api.Refuse(c, http.StatusForbidden, "Verify your email before connecting Discord.")
		return
	}
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not begin Discord sign-in.")
		return
	}
	setOAuthStateCookie(c, authorization.State, authorization.Expires)
	returnTo := ""
	if intent == DiscordSignIn {
		returnTo = safeInternalPath(params.ReturnTo)
	}
	setOAuthReturnCookie(c, returnTo, authorization.Expires)
	c.Redirect(http.StatusSeeOther, authorization.URL)
}

func (h *Handlers) CompleteDiscord(c *gin.Context) {
	q := api.ReadQuery(c)
	params := CompleteDiscordParams{
		State: api.QueryRequired(q, "state"),
		Code:  api.QueryText[string](q, "code"),
		Error: api.QueryText[string](q, "error"),
	}
	if q.Refused(c) {
		return
	}
	browserState, err := c.Cookie(oauthStateCookieName)
	if err != nil || subtle.ConstantTimeCompare([]byte(browserState), []byte(params.State)) != 1 {
		c.Redirect(http.StatusSeeOther, "/sign-in?discord=failed")
		return
	}
	returnTo := readOAuthReturnCookie(c)
	clearOAuthStateCookie(c)
	clearOAuthReturnCookie(c)
	if params.Error != nil || params.Code == nil {
		c.Redirect(http.StatusSeeOther, discordSignInDestination("cancelled", returnTo))
		return
	}
	completion, err := h.accounts.CompleteDiscord(
		c.Request.Context(), params.State, *params.Code, device(c),
	)
	attached := completion.Intent == DiscordAttach
	if err != nil {
		destination := discordSignInDestination("failed", returnTo)
		if attached {
			destination = "/settings?discord=failed"
		}
		switch {
		case errors.Is(err, ErrDiscordEmailConflict):
			if attached {
				destination = "/settings?discord=email-conflict"
			} else {
				destination = discordSignInDestination("email-conflict", returnTo)
			}
		case errors.Is(err, ErrBarred):
			destination = discordSignInDestination("barred", returnTo)
		case errors.Is(err, ErrDiscordClaimed):
			destination = "/settings?discord=claimed"
		}
		c.Redirect(http.StatusSeeOther, destination)
		return
	}
	if attached {
		c.Redirect(http.StatusSeeOther, "/settings?discord=attached")
		return
	}
	h.enter(c, completion.Entry)
	if completion.Entry.SecondStep {
		c.Redirect(http.StatusSeeOther, withReturn("/sign-in", "step", "code", returnTo))
		return
	}
	if completion.Created {
		c.Redirect(http.StatusSeeOther, withReturn("/welcome", "", "", returnTo))
		return
	}
	if returnTo == "" {
		returnTo = "/browse"
	}
	c.Redirect(http.StatusSeeOther, returnTo)
}

func (h *Handlers) SignOut(c *gin.Context) {
	token := api.SessionToken(c)
	if err := h.accounts.SignOut(c.Request.Context(), token); err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not sign out.")
		return
	}
	api.ClearSession(c)
	c.Status(http.StatusNoContent)
}

func (h *Handlers) GetSession(c *gin.Context) {
	current, err := api.Current(c)
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not read the signed-in account.")
		return
	}
	if current == nil {
		c.JSON(http.StatusOK, SessionState{User: nil})
		return
	}
	writer, err := h.blog.IsWriter(c.Request.Context(), current.ID)
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not read the signed-in account.")
		return
	}
	own, err := h.accounts.ReadOwnIdentity(c.Request.Context(), current.ID)
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not read the signed-in account.")
		return
	}
	if expires, err := h.accounts.RenewSession(c.Request.Context(), api.SessionToken(c), device(c)); err == nil {
		api.SetSession(c, api.SessionToken(c), expires)
	}
	user := toAPIAccount(*current)
	state := SessionState{User: &user, Writer: writer, DisplayName: own.DisplayName, ClosesAt: current.ClosesAt, TwoStep: current.TwoStep}
	if held := current.Lock; held != nil {
		state.Lock = &AccountLock{Closed: held.Closed, Reason: held.Reason, Until: held.Until, MayCopy: held.MayCopy}
	}
	if own.Avatar != nil {
		state.AvatarUrl = PictureURL(Avatar, own.Avatar.MediaID, own.Avatar.ImageSizeVersion)
	}
	c.JSON(http.StatusOK, state)
}

func (h *Handlers) VerifyEmail(c *gin.Context) {
	var request VerifyEmailRequest
	if err := c.ShouldBindJSON(&request); err != nil || request.Token == "" {
		api.Refuse(c, http.StatusBadRequest, "This link is incomplete. Open it from the email again.")
		return
	}
	verified, err := h.accounts.VerifyEmail(c.Request.Context(), request.Token)
	if err != nil {
		switch {
		case errors.Is(err, ErrVerification):
			api.Refuse(c, http.StatusBadRequest, "This link has expired or was already used.")
		case errors.Is(err, ErrEmailUnavailable):
			api.Refuse(c, http.StatusConflict, "Another account already uses this email.")
		default:
			api.Refuse(c, http.StatusInternalServerError, "Your email wasn't verified. Try again.")
		}
		return
	}
	c.JSON(http.StatusOK, toAPIAccount(verified))
}

func (h *Handlers) RequestPasswordReset(c *gin.Context) {
	if !h.allowAccountAttempt(c, "account-password-reset", accountPasswordResetLimit, time.Hour) {
		return
	}
	var request PasswordResetRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the account email as JSON.")
		return
	}
	if err := h.accounts.RequestPasswordReset(c.Request.Context(), string(request.Email)); err != nil {
		api.Refuse(c, http.StatusInternalServerError, "The email wasn't sent. Try again.")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) CompletePasswordReset(c *gin.Context) {
	if !h.allowAccountAttempt(
		c,
		"account-password-reset-complete",
		accountPasswordResetCompleteLimit,
		time.Hour,
	) {
		return
	}
	var request CompletePasswordResetRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the reset token and new password as JSON.")
		return
	}
	err := h.accounts.CompletePasswordReset(
		c.Request.Context(), request.Token, request.Password,
	)
	if err != nil {
		var field FieldError
		switch {
		case errors.As(err, &field):
			api.RefuseField(c, http.StatusBadRequest, field.Field, field.Message)
		case errors.Is(err, ErrPasswordReset):
			api.Refuse(c, http.StatusBadRequest, "This link has expired or was already used.")
		default:
			api.Refuse(c, http.StatusInternalServerError, "Your password wasn't changed. Try again.")
		}
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) allowAccountAttempt(
	c *gin.Context,
	action string,
	limit int32,
	window time.Duration,
) bool {
	err := h.apps.Throttle(c.Request.Context(), action, api.RequestSource(c), limit, window)
	if err == nil {
		return true
	}
	var limited *connect.RateLimitError
	if errors.As(err, &limited) {
		seconds := int((limited.After + time.Second - 1) / time.Second)
		c.Header("Retry-After", strconv.Itoa(seconds))
		api.Refuse(c, http.StatusTooManyRequests, "Too many tries.")
		return false
	}
	api.Refuse(c, http.StatusInternalServerError, "Could not check the request limit.")
	return false
}

func (h *Handlers) RenameHandle(c *gin.Context) {
	if locked(c) {
		return
	}
	var request RenameHandleRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the new handle as JSON.")
		return
	}
	token := api.SessionToken(c)
	updated, err := h.accounts.RenameHandle(c.Request.Context(), token, request.Handle)
	if err != nil {
		var field FieldError
		switch {
		case errors.As(err, &field):
			api.RefuseField(c, http.StatusBadRequest, field.Field, field.Message)
		case errors.Is(err, ErrUnauthorized):
			api.Refuse(c, http.StatusUnauthorized, "Sign in before changing your handle.")
		case errors.Is(err, ErrEmailUnverified):
			api.Refuse(c, http.StatusForbidden, "Verify your email before changing your handle.")
		case errors.Is(err, ErrHandleUnavailable):
			api.RefuseField(c, http.StatusConflict, "handle", "That handle is taken.")
		default:
			api.Refuse(c, http.StatusInternalServerError, "Your handle wasn't changed. Try again.")
		}
		return
	}
	c.JSON(http.StatusOK, toAPIAccount(updated))
}

func (h *Handlers) ChangeEmail(c *gin.Context) {
	if locked(c) {
		return
	}
	if !h.allowAccountAttempt(c, "account-email", accountEmailLimit, time.Hour) {
		return
	}
	var request ChangeEmailRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the corrected email as JSON.")
		return
	}
	token := api.SessionToken(c)
	updated, err := h.accounts.ChangeEmail(
		c.Request.Context(), token, request.Email, request.Password,
	)
	if refuseWait(c, err) {
		return
	}
	if err != nil {
		var field FieldError
		switch {
		case errors.As(err, &field):
			api.RefuseField(c, http.StatusBadRequest, field.Field, field.Message)
		case errors.Is(err, ErrUnauthorized):
			api.Refuse(c, http.StatusUnauthorized, "Sign in before changing your email.")
		case errors.Is(err, ErrEmailUnavailable):
			api.RefuseField(c, http.StatusConflict, "email", "An account already uses that email.")
		case errors.Is(err, ErrBarred):
			api.RefuseField(c, http.StatusForbidden, "email", emailBarred)
		case errors.Is(err, ErrEmailUnchanged):
			api.RefuseField(c, http.StatusConflict, "email", "That's already your email.")
		case errors.Is(err, ErrCurrentPassword):
			api.RefuseField(c, http.StatusForbidden, "current", "That isn't your password.")
		default:
			api.Refuse(c, http.StatusInternalServerError, "Your email wasn't changed. Try again.")
		}
		return
	}
	c.JSON(http.StatusOK, toAPIAccount(updated))
}

func (h *Handlers) SetPassword(c *gin.Context) {
	if locked(c) {
		return
	}
	var request PasswordRequest
	if err := c.ShouldBindJSON(&request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the new password as JSON.")
		return
	}
	token := api.SessionToken(c)
	updated, err := h.accounts.SetPassword(c.Request.Context(), token, request.Current, request.Password)
	if refuseWait(c, err) {
		return
	}
	if err != nil {
		var field FieldError
		switch {
		case errors.As(err, &field):
			api.RefuseField(c, http.StatusBadRequest, field.Field, field.Message)
		case errors.Is(err, ErrUnauthorized):
			api.Refuse(c, http.StatusUnauthorized, "Sign in before setting a password.")
		case errors.Is(err, ErrCurrentPassword):
			api.RefuseField(c, http.StatusForbidden, "current", "That isn't your password.")
		default:
			api.Refuse(c, http.StatusInternalServerError, "Your password wasn't changed. Try again.")
		}
		return
	}
	c.JSON(http.StatusOK, toAPIAccount(updated))
}

func (h *Handlers) SetNsfwPreference(c *gin.Context) {
	var request NsfwPreferenceRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil || !request.Preference.Valid() {
		api.Refuse(c, http.StatusBadRequest, "Choose hidden, blurred or shown.")
		return
	}
	token := api.SessionToken(c)
	err := h.accounts.SetNSFWPreference(
		c.Request.Context(), token, NSFWPreference(request.Preference),
	)
	if errors.Is(err, ErrUnauthorized) {
		api.Refuse(c, http.StatusUnauthorized, "Sign in before saving a content preference.")
		return
	}
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not save the content preference.")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) GetPreferences(c *gin.Context) {
	current, err := api.Current(c)
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not read the signed-in account.")
		return
	}
	if current == nil {
		api.Refuse(c, http.StatusUnauthorized, "Sign in to see your preferences.")
		return
	}
	preferences, err := h.accounts.Preferences(c.Request.Context(), api.SessionToken(c))
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "Could not read your preferences.")
		return
	}
	c.JSON(http.StatusOK, ReaderPreferences{
		App:            preferences.App,
		NsfwPreference: NsfwPreferenceRequestPreference(preferences.NSFW),
	})
}

func (h *Handlers) SetAppPreference(c *gin.Context) {
	var request AppPreferenceRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the app as JSON.")
		return
	}
	err := h.accounts.SetAppPreference(c.Request.Context(), api.SessionToken(c), request.App)
	var field FieldError
	switch {
	case errors.As(err, &field):
		api.RefuseField(c, http.StatusBadRequest, field.Field, field.Message)
	case errors.Is(err, ErrUnauthorized):
		api.Refuse(c, http.StatusUnauthorized, "Sign in before saving an app preference.")
	case err != nil:
		api.Refuse(c, http.StatusInternalServerError, "Could not save the app preference.")
	default:
		c.Status(http.StatusNoContent)
	}
}

func (h *Handlers) DetachDiscord(c *gin.Context) {
	if locked(c) {
		return
	}
	token := api.SessionToken(c)
	updated, err := h.accounts.DetachDiscord(c.Request.Context(), token)
	if err != nil {
		switch {
		case errors.Is(err, ErrUnauthorized):
			api.Refuse(c, http.StatusUnauthorized, "Sign in to disconnect Discord.")
		case errors.Is(err, ErrLastSignInMethod):
			api.Refuse(c, http.StatusConflict, "Verify your email and set a password before disconnecting Discord.")
		case errors.Is(err, ErrDiscordNotLinked):
			api.Refuse(c, http.StatusConflict, "Discord isn't connected to this account.")
		default:
			api.Refuse(c, http.StatusInternalServerError, "Discord wasn't disconnected. Try again.")
		}
		return
	}
	c.JSON(http.StatusOK, toAPIAccount(updated))
}

const emailBarred = "That email can't be used on Illarin."

// locked refuses a suspended or closed account where a handler reads the session itself
func locked(c *gin.Context) bool {
	current, err := api.Current(c)
	if err != nil || current == nil || current.Lock == nil {
		return false
	}
	api.RefuseLocked(c, *current.Lock)
	return true
}

func (h *Handlers) accountError(c *gin.Context, err error) {
	var field FieldError
	switch {
	case errors.As(err, &field):
		api.RefuseField(c, http.StatusBadRequest, field.Field, field.Message)
	case errors.Is(err, ErrHandleUnavailable):
		api.RefuseField(c, http.StatusConflict, "handle", "That handle is taken.")
	case errors.Is(err, ErrEmailBelongsDiscord):
		api.RefuseField(c, http.StatusConflict, "email", "That email belongs to an account that signs in with Discord.")
	case errors.Is(err, ErrEmailUnavailable):
		api.RefuseField(c, http.StatusConflict, "email", "An account already uses that email.")
	case errors.Is(err, ErrBarred):
		api.RefuseField(c, http.StatusForbidden, "email", emailBarred)
	default:
		logSignUpFailure(err)
		api.Refuse(c, http.StatusInternalServerError, "Your account wasn't created. Try again.")
	}
}

func logSignUpFailure(err error) {
	stage := "sign up"
	if errors.Unwrap(err) != nil {
		stage, _, _ = strings.Cut(err.Error(), ": ")
	}
	root := err
	for errors.Unwrap(root) != nil {
		root = errors.Unwrap(root)
	}
	cause := fmt.Sprintf("%T", root)
	switch failure := root.(type) {
	case *pgconn.PgError:
		cause = "SQLSTATE " + failure.Code
	case *textproto.Error:
		cause = fmt.Sprintf("SMTP %d", failure.Code)
	case *microsoftHTTPError:
		cause = fmt.Sprintf("%s: HTTP %d", failure.action, failure.status)
	default:
		if errors.Is(err, context.DeadlineExceeded) {
			cause = context.DeadlineExceeded.Error()
		} else if errors.Is(err, context.Canceled) {
			cause = context.Canceled.Error()
		}
	}
	log.Printf("account sign-up failed: stage=%q cause=%q", stage, cause)
}

func setOAuthStateCookie(c *gin.Context, state string, expires time.Time) {
	api.SetCookie(c, oauthStateCookieName, state, expires)
}

func clearOAuthStateCookie(c *gin.Context) {
	api.ClearCookie(c, oauthStateCookieName)
}

func setOAuthReturnCookie(c *gin.Context, destination string, expires time.Time) {
	encoded := base64.RawURLEncoding.EncodeToString([]byte(destination))
	api.SetCookie(c, oauthReturnCookieName, encoded, expires)
}

func readOAuthReturnCookie(c *gin.Context) string {
	encoded, err := c.Cookie(oauthReturnCookieName)
	if err != nil || encoded == "" {
		return ""
	}
	decoded, err := base64.RawURLEncoding.DecodeString(encoded)
	if err != nil {
		return ""
	}
	destination := string(decoded)
	return safeInternalPath(&destination)
}

func clearOAuthReturnCookie(c *gin.Context) {
	api.ClearCookie(c, oauthReturnCookieName)
}

func safeInternalPath(candidate *string) string {
	if candidate == nil || !strings.HasPrefix(*candidate, "/") ||
		strings.HasPrefix(*candidate, "//") || strings.Contains(*candidate, "\\") ||
		strings.IndexFunc(*candidate, func(character rune) bool {
			return character < ' ' || character == '\u007f'
		}) >= 0 {
		return ""
	}
	return *candidate
}

func discordSignInDestination(status, returnTo string) string {
	return withReturn("/sign-in", "discord", status, returnTo)
}

func withReturn(path, name, value, returnTo string) string {
	query := url.Values{}
	if name != "" {
		query.Set(name, value)
	}
	if returnTo != "" {
		query.Set("returnTo", returnTo)
	}
	if len(query) == 0 {
		return path
	}
	return path + "?" + query.Encode()
}

func toAPIAccount(value api.Account) Account {
	result := Account{
		Id:            value.ID,
		Handle:        value.Handle,
		EmailVerified: value.EmailVerified,
		DiscordLinked: value.DiscordLinked,
		HasPassword:   value.HasPassword,
		Role:          AccountRole(value.Role),
	}
	result.Email = value.Email
	return result
}
