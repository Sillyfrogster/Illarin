package private_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
	"github.com/google/uuid"
)

func TestPrivateTextReachesOnlyOwner(t *testing.T) {
	t.Parallel()
	router, session, _ := harness.NewConnectRouter(t)
	const privateText = "private-canary-51c0e2"
	workID := apitest.PublishPrivatePromptPreset(t, router, session, "Paper lanterns", privateText)
	reader := apitest.SignUp(t, router, "reader@example.com", "signed.reader")

	for who, viewer := range map[string]*http.Cookie{"signed out": nil, "another account": reader} {
		for path, answer := range apitest.ReadEverything(t, router, viewer, "verified.creator", workID, uuid.NewString()) {
			if strings.Contains(answer, privateText) {
				t.Errorf("%s read the private prompt at %s", who, path)
			}
		}
	}

	owner := apitest.FetchWork(t, router, session, workID)
	if !strings.Contains(string(owner.Parts["prompt_fragments"].Content), privateText) {
		t.Error("the owner’s own page is missing the private prompt")
	}
}
