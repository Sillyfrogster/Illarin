package connect_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/gin-gonic/gin"
)

var testConnectHMACKey = []byte("01234567890123456789012345678901")

func listConnectedApps(t *testing.T, r *gin.Engine, session *http.Cookie) []apitest.ConnectedApp {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/v1/connected-apps", nil)
	rec := apitest.Send(t, r, apitest.Authorized(req, session))
	apitest.AssertNoStore(t, rec)
	if rec.Code != http.StatusOK {
		t.Fatalf("list connected apps status = %d, want 200. body: %s", rec.Code, rec.Body.String())
	}
	var list struct {
		Items []apitest.ConnectedApp `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &list); err != nil {
		t.Fatalf("decode connected apps: %v", err)
	}
	return list.Items
}

func connectedAppByID(t *testing.T, apps []apitest.ConnectedApp, id string) apitest.ConnectedApp {
	t.Helper()
	for _, app := range apps {
		if app.ID == id {
			return app
		}
	}
	t.Fatalf("connected app %s is absent from %+v", id, apps)
	return apitest.ConnectedApp{}
}

func TestDeviceLinkNeedsApproval(t *testing.T) {
	t.Parallel()
	r, session, _ := harness.NewConnectRouter(t)
	started, raw := apitest.StartConnection(t, r,
		apitest.ConnectionStartBody("Example client", "studio workstation", []string{"work:receive"}))

	if _, present := raw["verificationUrlComplete"]; present {
		t.Error("device response includes verificationUrlComplete; the human code must be entered manually")
	}
	if started.VerificationURL != apitest.BrowserOrigin+"/connect" {
		t.Errorf("verification URL = %q", started.VerificationURL)
	}
	if len(started.UserCode) != 9 || started.UserCode[4] != '-' {
		t.Errorf("user code = %q, want eight characters split by a dash", started.UserCode)
	}
	if len(started.DeviceCode) < 40 || started.DeviceCode == started.UserCode {
		t.Errorf("private device code = %q, human code = %q", started.DeviceCode, started.UserCode)
	}

	review, pending := apitest.ReviewConnectionRequest(t, r, session, started.UserCode)
	if review.Code != http.StatusOK {
		t.Fatalf("review status = %d, want 200. body: %s", review.Code, review.Body.String())
	}
	if pending.ApprovalToken == "" {
		t.Fatal("review response has no one-use approval token")
	}
	if pending.AppName != "Example client" || pending.Name != "studio workstation" {
		t.Errorf("pending identity = %q / %q", pending.AppName, pending.Name)
	}
	if !slices.Equal(pending.Permissions, []string{"work:receive"}) {
		t.Errorf("pending permissions = %v", pending.Permissions)
	}

	withoutCSRF := httptest.NewRequest(
		http.MethodPost, "/v1/connect/requests/"+started.UserCode+"/approve",
		strings.NewReader(apitest.JSONText(t, map[string]string{"approvalToken": pending.ApprovalToken})),
	)
	withoutCSRF.Header.Set("Content-Type", "application/json")
	withoutCSRF.AddCookie(session)
	rejected := apitest.Send(t, r, withoutCSRF)
	apitest.AssertNoStore(t, rejected)
	if rejected.Code != http.StatusForbidden {
		t.Fatalf("approval without browser proof = %d, want 403", rejected.Code)
	}

	approved := apitest.Send(t, r, apitest.BrowserRequest(
		t, http.MethodPost, "/v1/connect/requests/"+started.UserCode+"/approve",
		map[string]string{"approvalToken": pending.ApprovalToken}, session,
	))
	apitest.AssertNoStore(t, approved)
	if approved.Code != http.StatusOK {
		t.Fatalf("approval status = %d, want 200. body: %s", approved.Code, approved.Body.String())
	}

	polled := apitest.Poll(t, r, started.DeviceCode)
	if polled.Code != http.StatusOK {
		t.Fatalf("poll status = %d, want 200. body: %s", polled.Code, polled.Body.String())
	}
	credentials := apitest.DecodeResponse[apitest.PolledConnection](t, polled)
	if credentials.Status != "connected" || credentials.AccessToken == nil || credentials.RefreshToken == nil || credentials.ConnectedApp == nil {
		t.Fatalf("poll after approval = %+v, want a token pair", credentials)
	}
	if !strings.HasPrefix(*credentials.AccessToken, "ia1.") || !strings.HasPrefix(*credentials.RefreshToken, "ir1.") {
		t.Errorf("unexpected token types: access %q refresh %q", *credentials.AccessToken, *credentials.RefreshToken)
	}
	if credentials.ConnectedApp.AppName != "Example client" || credentials.ConnectedApp.Name != "studio workstation" {
		t.Errorf("linked connected app = %+v", credentials.ConnectedApp)
	}
}

func TestDeviceApprovalIsPerPerson(t *testing.T) {
	t.Parallel()
	r, firstSession, pool := harness.NewConnectRouter(t)
	secondSession := apitest.AddVerifiedUser(
		t, r, pool, "second.creator@example.com", "second.creator",
	)
	started, _ := apitest.StartConnection(t, r,
		apitest.ConnectionStartBody("Example client", "review test", []string{"work:receive"}))

	firstReview, first := apitest.ReviewConnectionRequest(t, r, firstSession, started.UserCode)
	reloadedReview, reloaded := apitest.ReviewConnectionRequest(t, r, firstSession, started.UserCode)
	if firstReview.Code != http.StatusOK || reloadedReview.Code != http.StatusOK {
		t.Fatalf("repeated review statuses = %d and %d, want 200", firstReview.Code, reloadedReview.Code)
	}
	if first.ApprovalToken == "" || first.ApprovalToken != reloaded.ApprovalToken {
		t.Fatalf("approval proof changed across tabs: %q then %q", first.ApprovalToken, reloaded.ApprovalToken)
	}

	otherReview, other := apitest.ReviewConnectionRequest(t, r, secondSession, started.UserCode)
	if otherReview.Code != http.StatusOK {
		t.Fatalf("second user review status = %d, want 200. body: %s", otherReview.Code, otherReview.Body.String())
	}
	if other.ApprovalToken == "" || other.ApprovalToken == first.ApprovalToken {
		t.Fatalf("approval proofs are not user-bound: first %q, second %q", first.ApprovalToken, other.ApprovalToken)
	}

	var reviewerMissing, proofMissing bool
	if err := pool.QueryRow(context.Background(), `
		select reviewed_by is null, review_token_hash is null
		  from connection_requests
		 where app_name = 'Example client' and name = 'review test'
	`).Scan(&reviewerMissing, &proofMissing); err != nil {
		t.Fatalf("read pending device review state: %v", err)
	}
	if !reviewerMissing || !proofMissing {
		t.Fatal("review GET claimed the device request or stored an approval proof")
	}

	crossUser := apitest.Send(t, r, apitest.BrowserRequest(
		t, http.MethodPost, "/v1/connect/requests/"+started.UserCode+"/approve",
		map[string]string{"approvalToken": first.ApprovalToken}, secondSession,
	))
	if crossUser.Code != http.StatusNotFound {
		t.Fatalf("cross-user approval status = %d, want 404. body: %s", crossUser.Code, crossUser.Body.String())
	}

	approved := apitest.Send(t, r, apitest.BrowserRequest(
		t, http.MethodPost, "/v1/connect/requests/"+started.UserCode+"/approve",
		map[string]string{"approvalToken": first.ApprovalToken}, firstSession,
	))
	if approved.Code != http.StatusOK {
		t.Fatalf("approval after repeated reviews = %d, want 200. body: %s", approved.Code, approved.Body.String())
	}
}

func TestDeviceDenialAndFastPolling(t *testing.T) {
	t.Parallel()
	t.Run("denial", func(t *testing.T) {
		r, session, _ := harness.NewConnectRouter(t)
		started, _ := apitest.StartConnection(t, r,
			apitest.ConnectionStartBody("Example client", "remote host", []string{"work:receive"}))
		_, pending := apitest.ReviewConnectionRequest(t, r, session, started.UserCode)

		denied := apitest.Send(t, r, apitest.BrowserRequest(
			t, http.MethodPost, "/v1/connect/requests/"+started.UserCode+"/deny",
			map[string]string{"approvalToken": pending.ApprovalToken}, session,
		))
		apitest.AssertNoStore(t, denied)
		if denied.Code != http.StatusNoContent {
			t.Fatalf("deny status = %d, want 204. body: %s", denied.Code, denied.Body.String())
		}

		result := apitest.Poll(t, r, started.DeviceCode)
		if result.Code != http.StatusBadRequest || !strings.Contains(result.Body.String(), `"access_denied"`) {
			t.Fatalf("poll after denial = %d %s, want access_denied", result.Code, result.Body.String())
		}
	})

	t.Run("slow down", func(t *testing.T) {
		r, _, _ := harness.NewConnectRouter(t)
		started, _ := apitest.StartConnection(t, r,
			apitest.ConnectionStartBody("Example client", "remote host", []string{"work:receive"}))

		waiting := apitest.Poll(t, r, started.DeviceCode)
		if waiting.Code != http.StatusOK || apitest.DecodeResponse[apitest.PolledConnection](t, waiting).Status != "pending" {
			t.Fatalf("first poll = %d %s, want pending", waiting.Code, waiting.Body.String())
		}
		tooFast := apitest.Poll(t, r, started.DeviceCode)
		if tooFast.Code != http.StatusTooManyRequests || !strings.Contains(tooFast.Body.String(), `"slow_down"`) {
			t.Fatalf("fast poll = %d %s, want slow_down", tooFast.Code, tooFast.Body.String())
		}
		retryAfter, err := strconv.Atoi(tooFast.Header().Get("Retry-After"))
		if err != nil || retryAfter <= started.Interval {
			t.Errorf("Retry-After = %q, want an interval increased past %d", tooFast.Header().Get("Retry-After"), started.Interval)
		}
	})
}

func appStatus(t *testing.T, r *gin.Engine, accessToken string) int {
	t.Helper()
	return apitest.Send(t, r, apitest.AsApp(t, http.MethodGet, "/v1/connected-apps/me", accessToken, nil)).Code
}

func refresh(t *testing.T, r *gin.Engine, refreshToken string) *httptest.ResponseRecorder {
	t.Helper()
	rec := apitest.SendJSON(t, r, http.MethodPost, "/v1/connect/refresh",
		apitest.JSONText(t, map[string]string{"refreshToken": refreshToken}))
	apitest.AssertNoStore(t, rec)
	return rec
}

func refreshed(t *testing.T, r *gin.Engine, refreshToken string) apitest.AppCredentials {
	t.Helper()
	rec := refresh(t, r, refreshToken)
	if rec.Code != http.StatusOK {
		t.Fatalf("refresh = %d, want 200. body: %s", rec.Code, rec.Body.String())
	}
	return apitest.DecodeResponse[apitest.AppCredentials](t, rec)
}

func TestReusedRefreshTokenUnlinksApp(t *testing.T) {
	t.Parallel()
	r, session, _ := harness.NewConnectRouter(t)
	initial := apitest.ConnectApp(t, r, session, "Example client", "refresh test", []string{"work:receive"})
	renewed := refreshed(t, r, initial.RefreshToken)
	if got := appStatus(t, r, renewed.AccessToken); got != http.StatusOK {
		t.Fatalf("new access token = %d, want 200", got)
	}
	if got := appStatus(t, r, initial.AccessToken); got != http.StatusUnauthorized {
		t.Errorf("replaced access token after the new one was used = %d, want 401", got)
	}

	if reused := refresh(t, r, initial.RefreshToken); reused.Code != http.StatusUnauthorized {
		t.Fatalf("reused refresh token = %d, want 401. body: %s", reused.Code, reused.Body.String())
	}
	if got := appStatus(t, r, renewed.AccessToken); got != http.StatusUnauthorized {
		t.Errorf("access token after refresh reuse = %d, want 401", got)
	}
	if len(listConnectedApps(t, r, session)) != 0 {
		t.Error("the unlinked app is still listed")
	}
}

func TestLostRenewalKeepsLink(t *testing.T) {
	t.Parallel()
	r, session, _ := harness.NewConnectRouter(t)
	saved := apitest.ConnectApp(t, r, session, "Example client", "lost reply", []string{"work:receive"})
	refreshed(t, r, saved.RefreshToken)
	if got := appStatus(t, r, saved.AccessToken); got != http.StatusOK {
		t.Fatalf("saved access token after a lost renewal = %d, want 200", got)
	}
	again := refreshed(t, r, saved.RefreshToken)
	if got := appStatus(t, r, again.AccessToken); got != http.StatusOK {
		t.Fatalf("access token from the second renewal = %d, want 200", got)
	}
}

func TestSuspensionKeepsLink(t *testing.T) {
	t.Parallel()
	r, session, pool := harness.NewConnectRouter(t)
	app := apitest.ConnectApp(t, r, session, "Example client", "suspended", []string{"work:receive"})
	if _, err := pool.Exec(t.Context(), `insert into account_locks (user_id, closed, reason)
		select user_id, false, 'Spam.' from connected_apps where id = $1`, app.ConnectedApp.ID); err != nil {
		t.Fatal(err)
	}
	if got := appStatus(t, r, app.AccessToken); got != http.StatusServiceUnavailable {
		t.Errorf("a suspended account's app is answered %d, want 503", got)
	}
	if renewal := refresh(t, r, app.RefreshToken); renewal.Code != http.StatusServiceUnavailable || renewal.Header().Get("Retry-After") == "" {
		t.Errorf("a suspended account's renewal is answered %d, want 503 and when to retry", renewal.Code)
	}
	if _, err := pool.Exec(t.Context(), `delete from account_locks`); err != nil {
		t.Fatal(err)
	}
	if got := appStatus(t, r, app.AccessToken); got != http.StatusOK {
		t.Errorf("the link is answered %d after the suspension, want 200", got)
	}
}

func TestLinkEndsAfterQuietYear(t *testing.T) {
	t.Parallel()
	r, session, pool := harness.NewConnectRouter(t)
	kept := apitest.ConnectApp(t, r, session, "Example client", "eleven months", []string{"work:receive"})
	gone := apitest.ConnectApp(t, r, session, "Example client", "thirteen months", []string{"work:receive"})
	if kept.AccessTokenExpiresAt.Before(time.Now().AddDate(20, 0, 0)) {
		t.Errorf("access token says it ends at %s, so an app would renew it", kept.AccessTokenExpiresAt)
	}
	for id, months := range map[string]int{kept.ConnectedApp.ID: 11, gone.ConnectedApp.ID: 13} {
		if _, err := pool.Exec(t.Context(),
			`update connected_apps
			    set connected_at = now() - interval '3 years', last_seen_at = now() - make_interval(months => $2)
			  where id = $1`, id, months); err != nil {
			t.Fatal(err)
		}
	}
	if err := connect.NewApps(pool, "", nil, nil).EndIdleLinks(t.Context()); err != nil {
		t.Fatal(err)
	}
	if got := appStatus(t, r, kept.AccessToken); got != http.StatusOK {
		t.Errorf("app seen eleven months ago = %d, want 200", got)
	}
	if got := appStatus(t, r, gone.AccessToken); got != http.StatusUnauthorized {
		t.Errorf("app seen thirteen months ago = %d, want 401", got)
	}
}

func TestAppUnlinksItself(t *testing.T) {
	t.Parallel()
	r, session, _ := harness.NewConnectRouter(t)
	app := apitest.ConnectApp(t, r, session, "Example client", "leaving", []string{})
	other := apitest.ConnectApp(t, r, session, "Example client", "staying", []string{})
	rec := apitest.Send(t, r, apitest.AsApp(t, http.MethodDelete, "/v1/connected-apps/me", app.AccessToken, nil))
	if rec.Code != http.StatusNoContent {
		t.Fatalf("unlink = %d, want 204. body: %s", rec.Code, rec.Body.String())
	}
	if got := refresh(t, r, app.RefreshToken).Code; got != http.StatusUnauthorized {
		t.Errorf("refresh after unlinking = %d, want 401", got)
	}
	if got := appStatus(t, r, other.AccessToken); got != http.StatusOK {
		t.Errorf("the owner's other app = %d, want 200", got)
	}
}

func TestLinkedAppsAreIndependent(t *testing.T) {
	t.Parallel()
	r, session, _ := harness.NewConnectRouter(t)
	first := apitest.ConnectApp(
		t, r, session, "Example client", "studio workstation", []string{"work:receive"},
	)
	second := apitest.ConnectApp(
		t, r, session, "Example client", "remote host", []string{"work:receive", "library:sync"},
	)
	if first.ConnectedApp.ID == second.ConnectedApp.ID || first.RefreshToken == second.RefreshToken {
		t.Fatal("two installations of one application share identity or credentials")
	}

	updatedCapabilities := []string{
		"example.client:library-report",
		"example.client:work-install",
	}
	updatedFormats := []string{"portable-lore-v1", "portable-card-v1"}
	update := apitest.Send(t, r, apitest.AsApp(t, http.MethodPut, "/v1/connected-apps/me", first.AccessToken, map[string]any{
		"appVersion":      "1.1.0",
		"protocolVersion": 1,
		"capabilities":    updatedCapabilities,
		"acceptedFormats": updatedFormats,
	}))
	apitest.AssertNoStore(t, update)
	if update.Code != http.StatusOK {
		t.Fatalf("capabilities update status = %d, want 200. body: %s", update.Code, update.Body.String())
	}
	updated := apitest.DecodeResponse[apitest.ConnectedApp](t, update)
	if updated.ID != first.ConnectedApp.ID || updated.Name != first.ConnectedApp.Name {
		t.Errorf("capabilities update changed the installation: %+v", updated)
	}
	if !slices.Equal(updated.Capabilities, updatedCapabilities) || !slices.Equal(updated.AcceptedFormats, updatedFormats) {
		t.Errorf("updated capabilities lost order: capabilities %v, formats %v", updated.Capabilities, updated.AcceptedFormats)
	}
	if !slices.Equal(updated.Permissions, []string{"work:receive"}) {
		t.Errorf("capabilities update changed granted permissions to %v", updated.Permissions)
	}
	refresh := apitest.SendJSON(t, r, http.MethodPost, "/v1/connect/refresh",
		apitest.JSONText(t, map[string]string{"refreshToken": first.RefreshToken}))
	if refresh.Code != http.StatusOK {
		t.Fatalf("saved refresh token after update = %d, want 200. body: %s", refresh.Code, refresh.Body.String())
	}
	rotated := apitest.DecodeResponse[apitest.AppCredentials](t, refresh)
	if rotated.ConnectedApp.ID != first.ConnectedApp.ID ||
		!slices.Equal(rotated.ConnectedApp.Permissions, []string{"work:receive"}) ||
		!slices.Equal(rotated.ConnectedApp.Capabilities, updatedCapabilities) {
		t.Errorf("refresh after update changed the installation, grant or capabilities: %+v", rotated.ConnectedApp)
	}

	otherRec := apitest.Send(t, r, apitest.AsApp(t, http.MethodGet, "/v1/connected-apps/me", second.AccessToken, nil))
	apitest.AssertNoStore(t, otherRec)
	if otherRec.Code != http.StatusOK {
		t.Fatalf("second connected app status = %d, want 200. body: %s", otherRec.Code, otherRec.Body.String())
	}
	other := apitest.DecodeResponse[apitest.ConnectedApp](t, otherRec)
	if !slices.Equal(other.Capabilities, []string{"example.client:work-install"}) ||
		!slices.Equal(other.AcceptedFormats, []string{"portable-card-v1"}) ||
		!slices.Equal(other.Permissions, []string{"work:receive", "library:sync"}) {
		t.Errorf("first connected app update changed the second: %+v", other)
	}

	revoke := apitest.Send(t, r, apitest.BrowserRequest(
		t, http.MethodDelete, "/v1/connected-apps/"+first.ConnectedApp.ID, nil, session,
	))
	apitest.AssertNoStore(t, revoke)
	if revoke.Code != http.StatusNoContent {
		t.Fatalf("revoke status = %d, want 204. body: %s", revoke.Code, revoke.Body.String())
	}
	if rec := apitest.Send(t, r, apitest.AsApp(t, http.MethodGet, "/v1/connected-apps/me", first.AccessToken, nil)); rec.Code != http.StatusUnauthorized {
		t.Errorf("revoked first connected app status = %d, want 401", rec.Code)
	}
	if rec := apitest.Send(t, r, apitest.AsApp(t, http.MethodGet, "/v1/connected-apps/me", second.AccessToken, nil)); rec.Code != http.StatusOK {
		t.Errorf("second connected app was affected by first revocation: status %d", rec.Code)
	}

	items := listConnectedApps(t, r, session)
	if len(items) != 1 {
		t.Fatalf("listed %d connected apps after revocation, want only the live one", len(items))
	}
	live := connectedAppByID(t, items, second.ConnectedApp.ID)
	if live.RevokedAt != nil || live.Name != "remote host" {
		t.Errorf("other connected app record = %+v", live)
	}
}

func TestRemoveUnusedApps(t *testing.T) {
	t.Parallel()
	r, session, pool := harness.NewConnectRouter(t)
	neverSeen := apitest.ConnectApp(t, r, session, "Lumiverse", "never-seen", []string{"work:receive"})
	stale := apitest.ConnectApp(t, r, session, "Lumiverse", "old-laptop", []string{"work:receive"})
	active := apitest.ConnectApp(t, r, session, "Lumiverse", "desk", []string{"work:receive"})
	justLinked := apitest.ConnectApp(t, r, session, "Lumiverse", "new-laptop", []string{"work:receive"})

	if _, err := pool.Exec(context.Background(),
		`update connected_apps set connected_at = now() - interval '31 days' where id = $1`, neverSeen.ConnectedApp.ID); err != nil {
		t.Fatalf("age never-seen app: %v", err)
	}
	if _, err := pool.Exec(context.Background(),
		`update connected_apps set last_seen_at = now() - interval '31 days' where id = $1`, stale.ConnectedApp.ID); err != nil {
		t.Fatalf("age stale app: %v", err)
	}
	if rec := apitest.Send(t, r, apitest.AsApp(t, http.MethodGet, "/v1/connected-apps/me", active.AccessToken, nil)); rec.Code != http.StatusOK {
		t.Fatalf("touch active app status = %d, want 200", rec.Code)
	}

	prune := apitest.Send(t, r, apitest.BrowserRequest(t, http.MethodDelete, "/v1/connected-apps/unused", nil, session))
	apitest.AssertNoStore(t, prune)
	if prune.Code != http.StatusOK {
		t.Fatalf("prune unused status = %d, want 200: %s", prune.Code, prune.Body.String())
	}
	result := apitest.DecodeResponse[struct {
		Removed int `json:"removed"`
	}](t, prune)
	if result.Removed != 2 {
		t.Fatalf("removed = %d, want 2", result.Removed)
	}

	items := listConnectedApps(t, r, session)
	if len(items) != 2 {
		t.Fatalf("remaining apps = %+v, want the active and the just-linked one", items)
	}
	connectedAppByID(t, items, active.ConnectedApp.ID)
	connectedAppByID(t, items, justLinked.ConnectedApp.ID)
	if rec := apitest.Send(t, r, apitest.AsApp(t, http.MethodGet, "/v1/connected-apps/me", neverSeen.AccessToken, nil)); rec.Code != http.StatusUnauthorized {
		t.Errorf("never-seen app token still worked: %d", rec.Code)
	}
	if rec := apitest.Send(t, r, apitest.AsApp(t, http.MethodGet, "/v1/connected-apps/me", stale.AccessToken, nil)); rec.Code != http.StatusUnauthorized {
		t.Errorf("stale app token still worked: %d", rec.Code)
	}
}

func TestLinkSecretsStoredHashed(t *testing.T) {
	t.Parallel()
	r, session, pool := harness.NewConnectRouter(t)
	started, _ := apitest.StartConnection(t, r,
		apitest.ConnectionStartBody("Example client", "storage test", []string{"work:receive"}))
	_, pending := apitest.ReviewConnectionRequest(t, r, session, started.UserCode)
	approved := apitest.Send(t, r, apitest.BrowserRequest(
		t, http.MethodPost, "/v1/connect/requests/"+started.UserCode+"/approve",
		map[string]string{"approvalToken": pending.ApprovalToken}, session,
	))
	if approved.Code != http.StatusOK {
		t.Fatalf("approve status = %d, want 200. body: %s", approved.Code, approved.Body.String())
	}
	polled := apitest.Poll(t, r, started.DeviceCode)
	result := apitest.DecodeResponse[apitest.PolledConnection](t, polled)
	if result.AccessToken == nil || result.RefreshToken == nil || result.ConnectedApp == nil {
		t.Fatalf("poll did not return a token pair: %+v", result)
	}

	var userCodeHash []byte
	if err := pool.QueryRow(context.Background(), `select user_code_hash from connection_requests`).Scan(&userCodeHash); err != nil {
		t.Fatalf("read human-code digest: %v", err)
	}
	normalizedCode := strings.ReplaceAll(started.UserCode, "-", "")
	mac := hmac.New(sha256.New, testConnectHMACKey)
	mac.Write([]byte("user-code"))
	mac.Write([]byte{0})
	mac.Write([]byte(normalizedCode))
	if !hmac.Equal(userCodeHash, mac.Sum(nil)) {
		t.Errorf("stored human-code digest is not the expected keyed digest")
	}
	plainHash := sha256.Sum256([]byte(normalizedCode))
	if bytes.Equal(userCodeHash, plainHash[:]) || bytes.Contains(userCodeHash, []byte(normalizedCode)) {
		t.Error("human code is recoverable from its stored value")
	}

	var refreshHash []byte
	if err := pool.QueryRow(context.Background(),
		`select refresh_token_hash from app_token_pairs where connected_app_id = $1`, result.ConnectedApp.ID,
	).Scan(&refreshHash); err != nil {
		t.Fatalf("read refresh-token hash: %v", err)
	}
	wantRefreshHash := sha256.Sum256([]byte(*result.RefreshToken))
	if !bytes.Equal(refreshHash, wantRefreshHash[:]) || bytes.Contains(refreshHash, []byte(*result.RefreshToken)) {
		t.Error("refresh token is not stored solely as its hash")
	}

	var accessHash []byte
	if err := pool.QueryRow(context.Background(),
		`select access_token_hash from app_token_pairs where connected_app_id = $1`, result.ConnectedApp.ID,
	).Scan(&accessHash); err != nil {
		t.Fatalf("read access-token hash: %v", err)
	}
	wantAccessHash := sha256.Sum256([]byte(*result.AccessToken))
	if !bytes.Equal(accessHash, wantAccessHash[:]) || bytes.Contains(accessHash, []byte(*result.AccessToken)) {
		t.Error("access token is not stored solely as its hash")
	}
}

func TestOversizedLinkRequestRefused(t *testing.T) {
	t.Parallel()
	r, _, _ := harness.NewConnectRouter(t)
	body := `{"appName":"` + strings.Repeat("x", connect.MaxConnectBodyBytes) + `"}`
	rec := apitest.SendJSON(t, r, http.MethodPost, "/v1/connect/requests", body)
	apitest.AssertNoStore(t, rec)
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized connect body status = %d, want 413. body: %s", rec.Code, rec.Body.String())
	}

	invalid := apitest.SendJSON(t, r, http.MethodPost, "/v1/connect/token", `{}`)
	apitest.AssertNoStore(t, invalid)
	if invalid.Code != http.StatusBadRequest {
		t.Errorf("invalid exchange status = %d, want 400", invalid.Code)
	}
}

func TestOnlyWrongCodesAreLimited(t *testing.T) {
	t.Parallel()
	r, session, _ := harness.NewConnectRouter(t)
	started, _ := apitest.StartConnection(t, r,
		apitest.ConnectionStartBody("Example client", "attempt test", []string{"work:receive"}))
	review := func(code string) int {
		req := httptest.NewRequest(http.MethodGet, "/v1/connect/requests/"+code, nil)
		rec := apitest.Send(t, r, apitest.Authorized(req, session))
		apitest.AssertNoStore(t, rec)
		return rec.Code
	}

	for range 4 {
		if got := review("BBBB-CCCC"); got != http.StatusNotFound {
			t.Fatalf("wrong code = %d, want 404", got)
		}
	}
	for range 3 {
		if got := review(started.UserCode); got != http.StatusOK {
			t.Fatalf("right code = %d, want 200", got)
		}
	}
	if got := review("BBBB-CCCC"); got != http.StatusNotFound {
		t.Fatalf("fifth wrong code = %d, want 404", got)
	}
	for _, code := range []string{"BBBB-CCCC", started.UserCode} {
		if got := review(code); got != http.StatusTooManyRequests {
			t.Errorf("%q after five wrong codes = %d, want 429", code, got)
		}
	}
}
