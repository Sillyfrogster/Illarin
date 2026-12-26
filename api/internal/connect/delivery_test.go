package connect_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func collected(t *testing.T, r *gin.Engine, token string) []apitest.CollectedSend {
	t.Helper()
	rec := apitest.Collect(t, r, token, nil)
	if rec.Code == http.StatusNoContent {
		return nil
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("collect status = %d, want 200: %s", rec.Code, rec.Body.String())
	}
	return apitest.DecodeResponse[apitest.CollectedSends](t, rec).Sends
}

func onlySend(t *testing.T, r *gin.Engine, token string) apitest.CollectedSend {
	t.Helper()
	sends := collected(t, r, token)
	if len(sends) != 1 {
		t.Fatalf("collected %+v, want one send", sends)
	}
	return sends[0]
}

func openFile(t *testing.T, r *gin.Engine, one apitest.CollectedSend) {
	t.Helper()
	if fetched := apitest.FetchSigned(t, r, one.Files[0].URL); fetched.Code != http.StatusOK {
		t.Fatalf("fetch = %d: %s", fetched.Code, fetched.Body.String())
	}
}

func breakWork(t *testing.T, pool *pgxpool.Pool, workID string) {
	t.Helper()
	if err := pgx.BeginFunc(context.Background(), pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(context.Background(), `set local session_replication_role = replica`); err != nil {
			return err
		}
		_, err := tx.Exec(context.Background(),
			`update work_versions set formats = '["unreadable"]' where work_id = $1`, workID)
		return err
	}); err != nil {
		t.Fatalf("break the work: %v", err)
	}
}

func timesTold(t *testing.T, pool *pgxpool.Pool, workID string) int {
	t.Helper()
	return rowCount(t, pool,
		`select count(*) from notification_events where type = 'delivery_failed' and work_id = $1`, workID)
}

func TestBrokenWorkHoldsUpNoOthers(t *testing.T) {
	t.Parallel()
	settings := apitest.SendSettings()
	settings.RetryWait = time.Millisecond
	r, session, pool, app, first := sendingApp(t, settings)
	broken := apitest.PublishedCharacter(t, r, session)
	last := apitest.PublishedCharacter(t, r, session)
	for _, workID := range []string{first, broken, last} {
		apitest.SendToApp(t, r, session, workID, app.ConnectedApp.ID)
	}
	breakWork(t, pool, broken)

	sends := collected(t, r, app.AccessToken)
	if len(sends) != 2 || sends[0].WorkID != first || sends[1].WorkID != last {
		t.Fatalf("collected %+v, want the works before and after the broken one", sends)
	}
	installed := []string{sends[0].ID, sends[1].ID}
	for range settings.MaxAttempts {
		time.Sleep(5 * time.Millisecond)
		apitest.Collect(t, r, app.AccessToken, installed)
	}

	if told := timesTold(t, pool, broken); told != 1 {
		t.Fatalf("the sender is told %d times about the broken work, want once", told)
	}
}

func TestFailedInstallTriedThreeTimes(t *testing.T) {
	t.Parallel()
	settings := apitest.SendSettings()
	settings.RetryWait = 0
	r, session, pool, app, workID := sendingApp(t, settings)
	apitest.SendToApp(t, r, session, workID, app.ConnectedApp.ID)

	openFile(t, r, onlySend(t, r, app.AccessToken))
	openFile(t, r, onlySend(t, r, app.AccessToken))
	tried := onlySend(t, r, app.AccessToken)
	last := reportFailure(t, r, app.AccessToken, tried.ID)
	if last.Code != http.StatusNoContent {
		t.Fatalf("collect after three failures = %d, want 204: %s", last.Code, last.Body.String())
	}

	failed := apitest.WorkConnectedApps(t, r, session, workID).Items[0].Send
	if failed.State != "failed" || *failed.Reason != "abandoned" || failed.AppSaid != "The disk is full." {
		t.Fatalf("send = %+v, want it failed in the app's words", failed)
	}
	if told := timesTold(t, pool, workID); told != 1 {
		t.Fatalf("the sender is told %d times, want once", told)
	}

	apitest.Collect(t, r, app.AccessToken, []string{tried.ID})
	if late := apitest.WorkConnectedApps(t, r, session, workID).Items[0]; late.Send.State != "delivered" || late.InstalledVersion == nil {
		t.Errorf("send = %+v, want a late confirmation believed", late.Send)
	}
}

func reportFailure(t *testing.T, r *gin.Engine, token, sendID string) *httptest.ResponseRecorder {
	t.Helper()
	return apitest.Send(t, r, apitest.AsApp(t, http.MethodPost, "/v1/sends/collect", token, map[string]any{
		"acknowledge": []string{},
		"failed":      []map[string]string{{"id": sendID, "reason": "The disk\n is full."}},
	}))
}

func TestRepeatedReportCountsOnce(t *testing.T) {
	t.Parallel()
	r, session, pool, app, workID := sendingApp(t, apitest.SendSettings())
	apitest.SendToApp(t, r, session, workID, app.ConnectedApp.ID)
	tried := onlySend(t, r, app.AccessToken)

	reportFailure(t, r, app.AccessToken, tried.ID)
	reportFailure(t, r, app.AccessToken, tried.ID)

	if failures := rowCount(t, pool, `select attempts from sends where work_id = $1`, workID); failures != 1 {
		t.Fatalf("one failure reported twice counts as %d", failures)
	}
}

func TestLostReplyIsNoFailure(t *testing.T) {
	t.Parallel()
	settings := apitest.SendSettings()
	settings.RetryWait = 0
	r, session, pool, app, workID := sendingApp(t, settings)
	apitest.SendToApp(t, r, session, workID, app.ConnectedApp.ID)

	for range settings.MaxUnopened - 1 {
		onlySend(t, r, app.AccessToken)
	}
	if failures := rowCount(t, pool, `select attempts from sends where work_id = $1`, workID); failures != 0 {
		t.Fatalf("lost replies counted as %d failures", failures)
	}
	arrived := onlySend(t, r, app.AccessToken)
	openFile(t, r, arrived)
	apitest.Collect(t, r, app.AccessToken, []string{arrived.ID})
	if send := apitest.WorkConnectedApps(t, r, session, workID).Items[0].Send; send.State != "delivered" {
		t.Fatalf("send = %+v, want it delivered", send)
	}
}

func TestSlowInstallIsNoFailure(t *testing.T) {
	t.Parallel()
	r, session, pool, app, workID := sendingApp(t, apitest.SendSettings())
	apitest.SendToApp(t, r, session, workID, app.ConnectedApp.ID)
	slow := onlySend(t, r, app.AccessToken)
	openFile(t, r, slow)
	if _, err := pool.Exec(context.Background(),
		`update sends set lease_expires_at = now() - interval '1 hour' where id = $1`, slow.ID); err != nil {
		t.Fatal(err)
	}

	apitest.Collect(t, r, app.AccessToken, []string{slow.ID})

	if send := apitest.WorkConnectedApps(t, r, session, workID).Items[0].Send; send.State != "delivered" {
		t.Fatalf("send = %+v, want it delivered", send)
	}
}

func TestSentFileIsTheNamedVersion(t *testing.T) {
	t.Parallel()
	r, session, _, app, workID := sendingApp(t, apitest.SendSettings())
	apitest.SendToApp(t, r, session, workID, app.ConnectedApp.ID)
	named := onlySend(t, r, app.AccessToken)
	publishChange(t, r, session, workID)

	if fetched := apitest.FetchSigned(t, r, named.Files[0].URL); fetched.Code != http.StatusNotFound {
		t.Fatalf("version 2 arrived as version %d: %d", named.VersionNumber, fetched.Code)
	}
	again := onlySend(t, r, app.AccessToken)
	if again.VersionNumber != 2 {
		t.Fatalf("the next check names version %d, want 2", again.VersionNumber)
	}
	openFile(t, r, again)
}

func TestDeliveryRemembersItsVersion(t *testing.T) {
	t.Parallel()
	r, session, pool := harness.NewConnectRouter(t)
	app := apitest.ConnectApp(t, r, session, "Paper Lantern", "desk",
		[]string{apitest.ReceivePermission, apitest.LibrarySyncPermission})
	apitest.DeclareFormats(t, r, app.AccessToken, []string{"test_opaque"})
	workID := apitest.PublishedCharacter(t, r, session)
	apitest.SendToApp(t, r, session, workID, app.ConnectedApp.ID)
	apitest.Collect(t, r, app.AccessToken, []string{onlySend(t, r, app.AccessToken).ID})
	if _, err := pool.Exec(context.Background(), `delete from sends`); err != nil {
		t.Fatal(err)
	}
	publishChange(t, r, session, workID)

	syncLibrary(t, r, app.AccessToken, true, nil, nil)
	apitest.ReportLibrary(t, r, app.AccessToken, "", workID)
	if state := apitest.WorkConnectedApps(t, r, session, workID).Items[0]; state.InstalledVersion == nil ||
		*state.InstalledVersion != 1 || !state.UpdateAvailable {
		t.Fatalf("state = %+v, want version 1 with an update, though the app names no version", state)
	}

	syncLibrary(t, r, app.AccessToken, false, nil, []string{workID})
	if state := apitest.WorkConnectedApps(t, r, session, workID).Items[0]; state.InstalledVersion != nil {
		t.Errorf("the app removed the work, but still has version %d", *state.InstalledVersion)
	}
}

func publishChange(t *testing.T, r *gin.Engine, session *http.Cookie, workID string) {
	t.Helper()
	changeTheWork(t, r, session, workID)
	if published := apitest.PublishWorkVersion(t, r, session, workID, `{}`); published.Code != http.StatusOK {
		t.Fatalf("publish = %d: %s", published.Code, published.Body.String())
	}
}
