package connect_test

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/gin-gonic/gin"
)

func TestOnlyItsOwnerCanSendADraftAndItCarriesTheLatestEdits(t *testing.T) {
	t.Parallel()
	router, session, pool := harness.NewConnectRouter(t)
	other := apitest.AddVerifiedUser(t, router, pool, "other@example.com", "other.reader")
	mine := apitest.ConnectApp(t, router, session, "Paper Lantern", "desk", []string{apitest.ReceivePermission})
	theirs := apitest.ConnectApp(t, router, other, "Paper Lantern", "desk", []string{apitest.ReceivePermission})
	for _, token := range []string{mine.AccessToken, theirs.AccessToken} {
		apitest.DeclareFormats(t, router, token, []string{"chara_card_v2", "test_opaque"})
	}
	started := apitest.StartCharacter(t, router, session)
	apitest.WriteCharacterFloor(t, router, session, started)

	if got := apitest.SendToApp(t, router, other, started.ID, theirs.ConnectedApp.ID); got.Code != http.StatusNotFound {
		t.Fatalf("a stranger sent a draft: %d", got.Code)
	}
	if fetched := sentFile(t, router, session, started.ID, mine); !strings.Contains(fetched, "She keeps the books that forget themselves.") {
		t.Fatalf("the draft arrived without its description: %s", fetched)
	}

	if got := apitest.PublishWork(t, router, session, started.ID); got.Code != http.StatusOK {
		t.Fatalf("publish = %d: %s", got.Code, got.Body.String())
	}
	work := apitest.FetchStartedWork(t, router, session, started.ID)
	core := apitest.BlockNamed(t, work.Blocks, "character_core")
	edited := apitest.EditableBlock(core)
	edited.Elements[0].Content = json.RawMessage(`{"text":"She burns them now."}`)
	if got := apitest.SaveBlock(t, router, session, started.ID, core.ID, edited); got.Code != http.StatusOK {
		t.Fatalf("edit = %d: %s", got.Code, got.Body.String())
	}
	if fetched := sentFile(t, router, session, started.ID, mine); !strings.Contains(fetched, "She burns them now.") {
		t.Errorf("the owner's app got the published description: %s", fetched)
	}
	if fetched := sentFile(t, router, other, started.ID, theirs); strings.Contains(fetched, "She burns them now.") {
		t.Error("someone else's app got an unpublished edit")
	}
}

func sentFile(
	t *testing.T, r *gin.Engine, session *http.Cookie, workID string, app apitest.AppCredentials,
) string {
	t.Helper()
	if queued := apitest.SendToApp(t, r, session, workID, app.ConnectedApp.ID); queued.Code != http.StatusAccepted {
		t.Fatalf("send = %d: %s", queued.Code, queued.Body.String())
	}
	collected := apitest.Collect(t, r, app.AccessToken, nil)
	if collected.Code != http.StatusOK {
		t.Fatalf("collect = %d: %s", collected.Code, collected.Body.String())
	}
	sent := apitest.DecodeResponse[apitest.CollectedSends](t, collected).Sends[0]
	fetched := apitest.FetchSigned(t, r, sent.Files[0].URL)
	if fetched.Code != http.StatusOK {
		t.Fatalf("fetch = %d: %s", fetched.Code, fetched.Body.String())
	}
	apitest.Collect(t, r, app.AccessToken, []string{sent.ID})
	return fetched.Body.String()
}
