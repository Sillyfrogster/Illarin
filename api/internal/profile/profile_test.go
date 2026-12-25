package profile_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/apitest"
)

func TestOwnerFillsAPublicProfileAndAVisitorReadsIt(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)

	saved := apitest.SaveProfile(t, r, session, `{
		"displayName":"Wren Ashdown",
		"biography":"Writes lorebooks about weather.",
		"contactEmail":"hello@example.com",
		"links":[
			{"label":"Notes","address":"https://example.com/notes"},
			{"label":"Workshop","address":"https://example.org/workshop"}
		]
	}`)
	if saved.Code != http.StatusOK {
		t.Fatalf("save status = %d, want 200: %s", saved.Code, saved.Body.String())
	}

	visitor := readProfile(t, r, "verified.creator")
	if visitor.Handle != "verified.creator" || visitor.DisplayName != "Wren Ashdown" {
		t.Fatalf("profile = %+v", visitor)
	}
	if visitor.Biography != "Writes lorebooks about weather." {
		t.Fatalf("biography = %q", visitor.Biography)
	}
	if visitor.ContactEmail != "hello@example.com" {
		t.Fatalf("contact = %q", visitor.ContactEmail)
	}
	if len(visitor.Links) != 2 ||
		visitor.Links[0].Label != "Notes" ||
		visitor.Links[1].Address != "https://example.org/workshop" {
		t.Fatalf("links = %+v", visitor.Links)
	}
}

func TestPublicContactIsNeverTakenFromASignInAddress(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)

	apitest.SaveProfile(t, r, session, `{
		"displayName":"Wren","biography":"","contactEmail":"","links":[]
	}`)

	visitor := readProfile(t, r, "verified.creator")
	if visitor.ContactEmail != "" {
		t.Fatalf("public contact filled itself in as %q", visitor.ContactEmail)
	}
}

func TestPublicProfileHidesEverySignInAndRoleField(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)
	apitest.SaveProfile(t, r, session, `{
		"displayName":"Wren","biography":"","contactEmail":"hello@example.com","links":[]
	}`)

	response := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/v1/profiles/verified.creator", nil))
	body := response.Body.String()
	for _, private := range []string{
		"verified@example.com", "emailVerified", "discordLinked", "hasPassword", "role",
	} {
		if strings.Contains(body, private) {
			t.Fatalf("public profile exposed %q: %s", private, body)
		}
	}
}

func TestAnUnverifiedAccountCannotEditItsPublicProfile(t *testing.T) {
	t.Parallel()
	r := harness.NewRouter(t)
	session := apitest.SignUp(t, r, "unverified@example.com", "unverified.one")

	response := apitest.SaveProfile(t, r, session, `{
		"displayName":"Wren","biography":"","contactEmail":"","links":[]
	}`)
	if response.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403: %s", response.Code, response.Body.String())
	}
}

func TestAProfileRefusesFieldsThatAreTooLongOrNotHTTPS(t *testing.T) {
	t.Parallel()
	r, session := harness.NewVerifiedRouter(t)
	tests := []struct {
		name string
		body string
	}{
		{
			name: "display name over the limit",
			body: `{"displayName":"` + strings.Repeat("n", 49) +
				`","biography":"","contactEmail":"","links":[]}`,
		},
		{
			name: "biography over the limit",
			body: `{"displayName":"","biography":"` + strings.Repeat("b", 1001) +
				`","contactEmail":"","links":[]}`,
		},
		{
			name: "contact that is not an address",
			body: `{"displayName":"","biography":"","contactEmail":"not-an-address","links":[]}`,
		},
		{
			name: "link that is not https",
			body: `{"displayName":"","biography":"","contactEmail":"","links":[` +
				`{"label":"Notes","address":"http://example.com"}]}`,
		},
		{
			name: "link without a label",
			body: `{"displayName":"","biography":"","contactEmail":"","links":[` +
				`{"label":"","address":"https://example.com"}]}`,
		},
		{
			name: "more links than a profile shows",
			body: `{"displayName":"","biography":"","contactEmail":"","links":[` +
				strings.TrimSuffix(strings.Repeat(
					`{"label":"Notes","address":"https://example.com"},`, 7), ",") + `]}`,
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			response := apitest.SaveProfile(t, r, session, test.body)
			if response.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400: %s", response.Code, response.Body.String())
			}
		})
	}
}

func readProfile(t *testing.T, r http.Handler, handle string) apitest.PublicProfile {
	t.Helper()
	response := apitest.Send(t, r, httptest.NewRequest(http.MethodGet, "/v1/profiles/"+handle, nil))
	if response.Code != http.StatusOK {
		t.Fatalf("read profile status = %d, want 200: %s", response.Code, response.Body.String())
	}
	var profile apitest.PublicProfile
	if err := json.Unmarshal(response.Body.Bytes(), &profile); err != nil {
		t.Fatalf("decode profile: %v", err)
	}
	return profile
}
