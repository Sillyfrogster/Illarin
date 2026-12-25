package account_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	discordapi "github.com/Sillyfrogster/Illarin/api/internal/discord"
	"github.com/google/uuid"
)

type discordStub struct {
	profile account.DiscordProfile
}

func (s *discordStub) AuthorizationURL(state string) string {
	return "https://discord.example/authorize?state=" + url.QueryEscape(state)
}

func (s *discordStub) ExchangeProfile(context.Context, string) (account.DiscordProfile, error) {
	return s.profile, nil
}

func TestDiscordSignUpSeedsAnAvailableHandleAndStartsASession(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:       "discord-reader-1",
		Username:      "Storyteller",
		Email:         "reader@example.com",
		EmailVerified: true,
	}}
	r := harness.NewRouterWithDiscord(t, provider)
	apitest.SignUp(t, r, "somebody-else@example.com", "storyteller")

	begin := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/v1/auth/discord", nil))
	if begin.Code != http.StatusSeeOther {
		t.Fatalf("begin status = %d, want 303. body: %s", begin.Code, begin.Body.String())
	}
	authorize, err := url.Parse(begin.Header().Get("Location"))
	if err != nil {
		t.Fatalf("parse authorization redirect: %v", err)
	}
	state := authorize.Query().Get("state")
	if state == "" {
		t.Fatal("authorization redirect has no OAuth state")
	}

	callback := apitest.Send(t, r, oauthCallbackRequest(t, begin, "accepted"))
	if callback.Code != http.StatusSeeOther {
		t.Fatalf("callback status = %d, want 303. body: %s", callback.Code, callback.Body.String())
	}
	if location := callback.Header().Get("Location"); location != "/welcome" {
		t.Errorf("callback redirects to %q, want /welcome", location)
	}
	stateAfterSignIn := apitest.SessionState(t, r, responseCookie(t, callback, api.SessionCookie))
	if stateAfterSignIn.Handle != "storyteller.2" || stateAfterSignIn.Email == nil ||
		*stateAfterSignIn.Email != "reader@example.com" || !stateAfterSignIn.EmailVerified ||
		!stateAfterSignIn.DiscordLinked || stateAfterSignIn.HasPassword {
		t.Errorf("Discord account = %+v", stateAfterSignIn)
	}
}

func TestDiscordResyncRefusesAnAddressVerifiedOnAnotherAccount(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:       "discord-owner",
		Username:      "FirstOwner",
		Email:         "original@example.com",
		EmailVerified: true,
	}}
	r := harness.NewRouterWithDiscord(t, provider)
	original := responseCookie(t, completeDiscordSignIn(t, r), api.SessionCookie)

	provider.profile = account.DiscordProfile{
		Subject:       "discord-other",
		Username:      "OtherOwner",
		Email:         "claimed@example.com",
		EmailVerified: true,
	}
	completeDiscordSignIn(t, r)

	provider.profile = account.DiscordProfile{
		Subject:       "discord-owner",
		Username:      "FirstOwner",
		Email:         "claimed@example.com",
		EmailVerified: true,
	}
	refused := completeDiscordSignIn(t, r)
	if refused.Code != http.StatusSeeOther ||
		refused.Header().Get("Location") != "/sign-in?discord=email-conflict" {
		t.Fatalf("resync response = %d %q, want email-conflict redirect",
			refused.Code, refused.Header().Get("Location"))
	}
	if hasResponseCookie(refused, api.SessionCookie) {
		t.Errorf("refused resync set a session cookie: %+v", refused.Result().Cookies())
	}
	current := apitest.SessionState(t, r, original)
	if current.Email == nil || *current.Email != "original@example.com" {
		t.Errorf("refused resync changed the existing address: %+v", current)
	}
}

func TestDiscordOfAnAccountThatStaffClosedCannotSignUpAgain(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject: "discord-closed", Username: "Closed", Email: "closed@example.com", EmailVerified: true,
	}}
	r, outbox, pool := harness.NewDiscordStack(t, provider)
	completeDiscordSignIn(t, r)
	tx, err := pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(t.Context())
	var id uuid.UUID
	if err := tx.QueryRow(t.Context(), `select id from users`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := account.HideClosed(t.Context(), tx, id); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(t.Context()); err != nil {
		t.Fatal(err)
	}
	accounts := apitest.NewAccounts(pool, outbox, nil, nil)
	if err := accounts.RemoveClosed(t.Context(), time.Now().Add(31*24*time.Hour)); err != nil {
		t.Fatal(err)
	}

	provider.profile.Email = "another@example.com"
	refused := completeDiscordSignIn(t, r)
	if location := refused.Header().Get("Location"); location != "/sign-in?discord=barred" || hasResponseCookie(refused, api.SessionCookie) {
		t.Fatalf("signing up again = %d %q", refused.Code, location)
	}
}

func TestEmailSignUpRefusesAnAddressHeldByADiscordAccount(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:       "discord-first",
		Username:      "DiscordFirst",
		Email:         "same-person@example.com",
		EmailVerified: true,
	}}
	r := harness.NewRouterWithDiscord(t, provider)
	completeDiscordSignIn(t, r)

	refused := apitest.SignUpRequest(t, r, "same-person@example.com", "second.account")
	if refused.Code != http.StatusConflict {
		t.Fatalf("email sign-up status = %d, want 409. body: %s",
			refused.Code, refused.Body.String())
	}
	var answer struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(refused.Body.Bytes(), &answer); err != nil {
		t.Fatalf("decode refusal: %v", err)
	}
	want := "That email belongs to an account that signs in with Discord."
	if answer.Error != want {
		t.Errorf("refusal = %q, want %q", answer.Error, want)
	}
}

func TestEmailAccountCanAttachDiscordWithoutReplacingItsAddress(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:       "fresh-discord-link",
		Username:      "ConnectedCreator",
		Email:         "discord-address@example.com",
		EmailVerified: true,
	}}
	r, outbox := harness.NewRouterWithDiscordAndOutbox(t, provider)
	session := apitest.SignUp(t, r, "creator-address@example.com", "connected.creator")
	verifyMessage(t, r, outbox.Messages[0])

	beginRequest := httptest.NewRequest(http.MethodGet, "/v1/auth/discord?intent=attach", nil)
	beginRequest.AddCookie(session)
	begin := apitest.Send(t, r, beginRequest)
	if begin.Code != http.StatusSeeOther {
		t.Fatalf("attach begin status = %d, want 303. body: %s", begin.Code, begin.Body.String())
	}
	callback := apitest.Send(t, r, oauthCallbackRequest(t, begin, "accepted"))
	if callback.Code != http.StatusSeeOther ||
		callback.Header().Get("Location") != "/settings?discord=attached" {
		t.Fatalf("attach callback = %d %q, want attached redirect",
			callback.Code, callback.Header().Get("Location"))
	}
	if hasResponseCookie(callback, api.SessionCookie) {
		t.Errorf("attach callback replaced the existing session: %+v", callback.Result().Cookies())
	}
	current := apitest.SessionState(t, r, session)
	if current.Email == nil || *current.Email != "creator-address@example.com" ||
		!current.EmailVerified || !current.DiscordLinked || !current.HasPassword {
		t.Errorf("attached account = %+v", current)
	}
	if len(outbox.Notices) != 1 {
		t.Errorf("notices = %v, want one about Discord", outbox.Notices)
	}

	provider.profile.Email = "changed-discord-address@example.com"
	signedIn := completeDiscordSignIn(t, r)
	resynced := apitest.SessionState(t, r, responseCookie(t, signedIn, api.SessionCookie))
	if resynced.Email == nil || *resynced.Email != "creator-address@example.com" {
		t.Errorf("Discord replaced a creator-owned email: %+v", resynced)
	}
}

func TestAttachingAnAlreadyClaimedDiscordIdentityRevealsNoAccount(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:       "already-claimed",
		Username:      "FirstLink",
		Email:         "first-link@example.com",
		EmailVerified: true,
	}}
	r, outbox := harness.NewRouterWithDiscordAndOutbox(t, provider)
	completeDiscordSignIn(t, r)

	session := apitest.SignUp(t, r, "second-link@example.com", "second.link")
	verifyMessage(t, r, outbox.Messages[0])
	beginRequest := httptest.NewRequest(http.MethodGet, "/v1/auth/discord?intent=attach", nil)
	beginRequest.AddCookie(session)
	begin := apitest.Send(t, r, beginRequest)
	refused := apitest.Send(t, r, oauthCallbackRequest(t, begin, "accepted"))
	if refused.Code != http.StatusSeeOther ||
		refused.Header().Get("Location") != "/settings?discord=claimed" {
		t.Fatalf("claimed attach = %d %q, want generic claimed redirect",
			refused.Code, refused.Header().Get("Location"))
	}
	if current := apitest.SessionState(t, r, session); current.DiscordLinked {
		t.Errorf("claimed Discord identity reached the second account: %+v", current)
	}
}

func TestDiscordCanDetachOnlyAfterAVerifiedEmailHasAPassword(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:       "detachable-discord",
		Username:      "Detachable",
		Email:         "detachable@example.com",
		EmailVerified: true,
	}}
	r, outbox := harness.NewRouterWithDiscordAndOutbox(t, provider)
	session := responseCookie(t, completeDiscordSignIn(t, r), api.SessionCookie)

	unsafeRequest := httptest.NewRequest(http.MethodDelete, "/v1/account/discord", nil)
	apitest.Authorized(unsafeRequest, session)
	unsafe := apitest.Send(t, r, unsafeRequest)
	if unsafe.Code != http.StatusConflict {
		t.Fatalf("Discord-only detach status = %d, want 409. body: %s",
			unsafe.Code, unsafe.Body.String())
	}
	if current := apitest.SessionState(t, r, session); !current.DiscordLinked {
		t.Errorf("refused detach removed Discord: %+v", current)
	}

	passwordRequest := httptest.NewRequest(http.MethodPut, "/v1/account/password",
		strings.NewReader(`{"password":"a new private password"}`))
	passwordRequest.Header.Set("Content-Type", "application/json")
	apitest.Authorized(passwordRequest, session)
	password := apitest.Send(t, r, passwordRequest)
	if password.Code != http.StatusOK {
		t.Fatalf("set password status = %d, want 200. body: %s",
			password.Code, password.Body.String())
	}
	replacementRequest := httptest.NewRequest(http.MethodPut, "/v1/account/password",
		strings.NewReader(`{"password":"replacement attempt"}`))
	replacementRequest.Header.Set("Content-Type", "application/json")
	apitest.Authorized(replacementRequest, session)
	if replacement := apitest.Send(t, r, replacementRequest); replacement.Code != http.StatusForbidden {
		t.Fatalf("replace password without the old one = %d, want 403. body: %s",
			replacement.Code, replacement.Body.String())
	}

	detachRequest := httptest.NewRequest(http.MethodDelete, "/v1/account/discord", nil)
	apitest.Authorized(detachRequest, session)
	detached := apitest.Send(t, r, detachRequest)
	if detached.Code != http.StatusOK {
		t.Fatalf("safe detach status = %d, want 200. body: %s",
			detached.Code, detached.Body.String())
	}
	current := apitest.SessionState(t, r, session)
	if current.DiscordLinked || !current.HasPassword || !current.EmailVerified {
		t.Errorf("account after detach = %+v", current)
	}

	signedIn := apitest.SendFromSite(t, r, http.MethodPost, "/v1/auth/sign-in", `{
		"email":"detachable@example.com",
		"password":"a new private password"
	}`)
	if signedIn.Code != http.StatusOK {
		t.Errorf("email sign-in after detach = %d, want 200. body: %s",
			signedIn.Code, signedIn.Body.String())
	}

	newOwner := apitest.SignUp(t, r, "new-owner@example.com", "new.owner")
	verifyMessage(t, r, outbox.Messages[0])
	beginRequest := httptest.NewRequest(http.MethodGet, "/v1/auth/discord?intent=attach", nil)
	beginRequest.AddCookie(newOwner)
	begin := apitest.Send(t, r, beginRequest)
	reused := apitest.Send(t, r, oauthCallbackRequest(t, begin, "accepted"))
	if reused.Code != http.StatusSeeOther ||
		reused.Header().Get("Location") != "/settings?discord=attached" {
		t.Fatalf("released identity attach = %d %q, want attached redirect",
			reused.Code, reused.Header().Get("Location"))
	}
	if current := apitest.SessionState(t, r, newOwner); !current.DiscordLinked {
		t.Errorf("released Discord identity was not reusable: %+v", current)
	}
}

func TestPasswordResetSetsTheFirstPasswordForADiscordAccount(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:       "recovery-discord",
		Username:      "RecoveryReader",
		Email:         "recover@example.com",
		EmailVerified: true,
	}}
	r, outbox := harness.NewRouterWithDiscordAndOutbox(t, provider)
	completeDiscordSignIn(t, r)

	requested := apitest.SendFromSite(t, r, http.MethodPost, "/v1/auth/password-reset", `{
		"email":"recover@example.com"
	}`)
	if requested.Code != http.StatusNoContent {
		t.Fatalf("reset request status = %d, want 204. body: %s",
			requested.Code, requested.Body.String())
	}
	if len(outbox.PasswordResets) != 1 ||
		outbox.PasswordResets[0].Address != "recover@example.com" {
		t.Fatalf("password reset outbox = %+v", outbox.PasswordResets)
	}
	resetURL, err := url.Parse(outbox.PasswordResets[0].Link)
	if err != nil {
		t.Fatalf("parse password reset link: %v", err)
	}
	token := resetURL.Query().Get("token")
	completed := apitest.SendFromSite(t, r, http.MethodPost, "/v1/auth/password-reset/complete", `{
		"token":"`+token+`",
		"password":"first account password"
	}`)
	if completed.Code != http.StatusNoContent {
		t.Fatalf("reset completion status = %d, want 204. body: %s",
			completed.Code, completed.Body.String())
	}
	reused := apitest.SendFromSite(t, r, http.MethodPost, "/v1/auth/password-reset/complete", `{
		"token":"`+token+`",
		"password":"replacement"
	}`)
	if reused.Code != http.StatusBadRequest {
		t.Errorf("reused reset status = %d, want 400", reused.Code)
	}

	signedIn := apitest.SendFromSite(t, r, http.MethodPost, "/v1/auth/sign-in", `{
		"email":"recover@example.com",
		"password":"first account password"
	}`)
	if signedIn.Code != http.StatusOK {
		t.Errorf("first-password sign-in = %d, want 200. body: %s",
			signedIn.Code, signedIn.Body.String())
	}
}

func TestDiscordOAuthRequestsIdentifyAndEmailFromTheProvider(t *testing.T) {
	t.Parallel()
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, request *http.Request) {
		switch request.URL.Path {
		case "/api/v10/oauth2/token":
			if err := request.ParseForm(); err != nil {
				t.Errorf("parse token form: %v", err)
			}
			if request.Form.Get("client_id") != "client-id" ||
				request.Form.Get("client_secret") != "client-secret" ||
				request.Form.Get("grant_type") != "authorization_code" ||
				request.Form.Get("code") != "provider-code" ||
				request.Form.Get("redirect_uri") != "http://localhost:3000/api/v1/auth/discord/callback" {
				t.Errorf("token form = %v", request.Form)
			}
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"access_token":"user-token","token_type":"Bearer"}`)
		case "/api/v10/users/@me":
			if authorization := request.Header.Get("Authorization"); authorization != "Bearer user-token" {
				t.Errorf("user authorization = %q", authorization)
			}
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{
				"id":"provider-user",
				"username":"ProviderReader",
				"email":"provider@example.com",
				"verified":true
			}`)
		default:
			http.NotFound(w, request)
		}
	}))
	defer upstream.Close()

	provider, err := discordapi.NewClient(discordapi.Config{
		ClientID:              "client-id",
		ClientSecret:          "client-secret",
		RedirectURI:           "http://localhost:3000/api/v1/auth/discord/callback",
		AuthorizationEndpoint: upstream.URL + "/oauth2/authorize",
		TokenEndpoint:         upstream.URL + "/api/v10/oauth2/token",
		UserEndpoint:          upstream.URL + "/api/v10/users/@me",
		CDNEndpoint:           upstream.URL + "/cdn",
	}, upstream.Client())
	if err != nil {
		t.Fatalf("create Discord client: %v", err)
	}
	r := harness.NewRouterWithDiscord(t, provider)

	begin := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/v1/auth/discord", nil))
	authorize, err := url.Parse(begin.Header().Get("Location"))
	if err != nil {
		t.Fatalf("parse authorization URL: %v", err)
	}
	if authorize.Query().Get("scope") != "identify email" ||
		authorize.Query().Get("response_type") != "code" ||
		authorize.Query().Get("client_id") != "client-id" ||
		authorize.Query().Get("redirect_uri") != "http://localhost:3000/api/v1/auth/discord/callback" {
		t.Errorf("authorization query = %v", authorize.Query())
	}
	callback := apitest.Send(t, r, oauthCallbackRequest(t, begin, "provider-code"))
	if callback.Code != http.StatusSeeOther || !hasResponseCookie(callback, api.SessionCookie) {
		t.Fatalf("provider callback = %d, cookies %v", callback.Code, callback.Result().Cookies())
	}
	current := apitest.SessionState(t, r, responseCookie(t, callback, api.SessionCookie))
	if current.Email == nil || *current.Email != "provider@example.com" ||
		!current.EmailVerified || !current.DiscordLinked {
		t.Errorf("provider account = %+v", current)
	}
}

func TestDiscordCallbackBelongsToTheBrowserThatBeganSignIn(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:  "state-bound-discord",
		Username: "StateBound",
	}}
	r := harness.NewRouterWithDiscord(t, provider)

	begin := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/v1/auth/discord", nil))
	authorize, err := url.Parse(begin.Header().Get("Location"))
	if err != nil {
		t.Fatalf("parse authorization redirect: %v", err)
	}
	cookies := begin.Result().Cookies()
	if len(cookies) != 2 || !hasResponseCookie(begin, account.OAuthStateCookieName) ||
		!hasResponseCookie(begin, account.OAuthReturnCookieName) {
		t.Fatalf("OAuth begin cookies = %+v, want state and return cookies", cookies)
	}
	callbackURL := "/v1/auth/discord/callback?code=accepted&state=" +
		url.QueryEscape(authorize.Query().Get("state"))

	foreignBrowser := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, callbackURL, nil))
	if foreignBrowser.Code != http.StatusSeeOther ||
		foreignBrowser.Header().Get("Location") != "/sign-in?discord=failed" {
		t.Fatalf("foreign callback = %d %q, want failed redirect",
			foreignBrowser.Code, foreignBrowser.Header().Get("Location"))
	}
	if sessionCookies := foreignBrowser.Result().Cookies(); len(sessionCookies) != 0 {
		t.Errorf("foreign callback set cookies: %+v", sessionCookies)
	}

	ownedRequest := httptest.NewRequest(http.MethodGet, callbackURL, nil)
	ownedRequest.AddCookie(cookies[0])
	owned := apitest.Send(t, r, ownedRequest)
	if owned.Code != http.StatusSeeOther || owned.Header().Get("Location") != "/welcome" {
		t.Fatalf("owned callback = %d %q, want welcome redirect",
			owned.Code, owned.Header().Get("Location"))
	}
	responseCookie(t, owned, api.SessionCookie)
}

func TestDiscordSignInReturnsToTheInternalPageThatStartedIt(t *testing.T) {
	t.Parallel()
	provider := &discordStub{profile: account.DiscordProfile{
		Subject:  "returning-discord",
		Username: "ReturningReader",
	}}
	r := harness.NewRouterWithDiscord(t, provider)

	begin := apitest.Send(t, r, httptest.NewRequest(
		http.MethodGet,
		"/v1/auth/discord?returnTo=%2Flink%3Fcode%3DABCD-1234",
		nil,
	))
	callback := apitest.Send(t, r, oauthCallbackRequest(t, begin, "accepted"))
	if callback.Code != http.StatusSeeOther ||
		callback.Header().Get("Location") != "/welcome?returnTo=%2Flink%3Fcode%3DABCD-1234" {
		t.Fatalf("callback = %d %q, want link return", callback.Code, callback.Header().Get("Location"))
	}

	unsafeBegin := apitest.Send(t, r, httptest.NewRequest(
		http.MethodGet,
		"/v1/auth/discord?returnTo=%2F%2Foutside.example",
		nil,
	))
	unsafeCallback := apitest.Send(t, r, oauthCallbackRequest(t, unsafeBegin, "accepted"))
	if unsafeCallback.Code != http.StatusSeeOther ||
		unsafeCallback.Header().Get("Location") != "/browse" {
		t.Fatalf("unsafe callback = %d %q, want browse", unsafeCallback.Code, unsafeCallback.Header().Get("Location"))
	}
}

func verifyMessage(
	t *testing.T,
	r http.Handler,
	message apitest.VerificationMessage,
) *httptest.ResponseRecorder {
	t.Helper()
	verificationURL, err := url.Parse(message.Link)
	if err != nil {
		t.Fatalf("parse verification link: %v", err)
	}
	verified := apitest.SendFromSite(t, r, http.MethodPost, "/v1/auth/verify-email",
		`{"token":"`+verificationURL.Query().Get("token")+`"}`)
	if verified.Code != http.StatusOK {
		t.Fatalf("verify status = %d, want 200. body: %s", verified.Code, verified.Body.String())
	}
	return verified
}

func completeDiscordSignIn(t *testing.T, r http.Handler) *httptest.ResponseRecorder {
	t.Helper()
	begin := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/v1/auth/discord", nil))
	if begin.Code != http.StatusSeeOther {
		t.Fatalf("begin status = %d, want 303. body: %s", begin.Code, begin.Body.String())
	}
	return apitest.Send(t, r, oauthCallbackRequest(t, begin, "accepted"))
}

func oauthCallbackRequest(
	t *testing.T,
	begin *httptest.ResponseRecorder,
	code string,
) *http.Request {
	t.Helper()
	authorize, err := url.Parse(begin.Header().Get("Location"))
	if err != nil {
		t.Fatalf("parse authorization redirect: %v", err)
	}
	request := httptest.NewRequest(http.MethodGet,
		"/v1/auth/discord/callback?code="+url.QueryEscape(code)+"&state="+
			url.QueryEscape(authorize.Query().Get("state")), nil)
	request.AddCookie(responseCookie(t, begin, account.OAuthStateCookieName))
	request.AddCookie(responseCookie(t, begin, account.OAuthReturnCookieName))
	return request
}

func responseCookie(
	t *testing.T,
	response *httptest.ResponseRecorder,
	name string,
) *http.Cookie {
	t.Helper()
	for _, cookie := range response.Result().Cookies() {
		if cookie.Name == name {
			return cookie
		}
	}
	t.Fatalf("response cookies = %+v, want %s", response.Result().Cookies(), name)
	return nil
}

func hasResponseCookie(response *httptest.ResponseRecorder, name string) bool {
	for _, cookie := range response.Result().Cookies() {
		if cookie.Name == name {
			return true
		}
	}
	return false
}
