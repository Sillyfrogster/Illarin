package connect

import (
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
)

func TestUnknownPermissionsRefused(t *testing.T) {
	t.Parallel()
	both, err := canonicalPermissions([]Permission{PermissionSyncLibrary, PermissionReceiveWorks})
	if err != nil {
		t.Fatalf("both permissions: %v", err)
	}
	if len(both) != 2 || both[0] != PermissionReceiveWorks || both[1] != PermissionSyncLibrary {
		t.Errorf("canonical order = %v", both)
	}

	one, err := canonicalPermissions([]Permission{PermissionSyncLibrary})
	if err != nil || len(one) != 1 || one[0] != PermissionSyncLibrary {
		t.Errorf("one permission = %v, %v", one, err)
	}

	if none, err := canonicalPermissions(nil); err != nil || len(none) != 0 {
		t.Errorf("no permissions = %v, %v, want an empty set", none, err)
	}

	for _, requested := range [][]Permission{
		{"asset:write"},
		{PermissionReceiveWorks, PermissionReceiveWorks},
		{PermissionReceiveWorks, "asset:write"},
	} {
		if _, err := canonicalPermissions(requested); !errors.Is(err, ErrInvalidPermissions) {
			t.Errorf("canonicalPermissions(%v) error = %v, want a refusal", requested, err)
		}
	}
}

func TestUserCodeReadAsTyped(t *testing.T) {
	t.Parallel()
	code, err := newCode(codeLength)
	if err != nil {
		t.Fatalf("new code: %v", err)
	}
	shown := FormatUserCode(code)

	for _, typed := range []string{shown, strings.ToLower(shown), code, "  " + shown + "  "} {
		normalized, ok := normalizeUserCode(typed)
		if !ok || normalized != code {
			t.Errorf("normalizeUserCode(%q) = %q, %v, want %q", typed, normalized, ok, code)
		}
	}
	for _, typed := range []string{
		"", "SHORT", code + "B", "AEIO" + code[4:], strings.Repeat("-", 1000) + code,
	} {
		if _, ok := normalizeUserCode(typed); ok {
			t.Errorf("normalizeUserCode(%q) accepted a code it cannot be", typed)
		}
	}
}

func TestOversizedCodeRefused(t *testing.T) {
	t.Parallel()
	code, _, err := newOpaqueCode()
	if err != nil {
		t.Fatalf("new opaque code: %v", err)
	}
	if _, ok := opaqueCodeHash(code); !ok {
		t.Fatal("a fresh opaque code was refused")
	}
	if _, ok := opaqueCodeHash(code + strings.Repeat("A", 1000)); ok {
		t.Fatal("an oversized opaque code was accepted")
	}
}

func TestCallbackMustBeLocal(t *testing.T) {
	t.Parallel()
	verifier := strings.Repeat("v", 64)
	digest := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(digest[:])
	base := AuthorizationInput{
		StartInput:          testStart(PermissionReceiveWorks),
		RedirectURI:         "http://127.0.0.1:49152/link/callback",
		State:               strings.Repeat("s", 43),
		CodeChallenge:       challenge,
		CodeChallengeMethod: "S256",
	}
	if _, err := validateAuthorization(base); err != nil {
		t.Fatalf("valid authorization: %v", err)
	}
	if !challengeMatches(verifier, challenge) || challengeMatches(strings.Repeat("x", 64), challenge) {
		t.Error("S256 verifier comparison did not bind the original verifier")
	}

	for _, callback := range []string{
		"http://[::1]:49152/link/callback",
		"http://127.0.0.1:1/link/callback",
	} {
		candidate := base
		candidate.RedirectURI = callback
		if _, err := validateAuthorization(candidate); err != nil {
			t.Errorf("loopback callback %q: %v", callback, err)
		}
	}
	for _, callback := range []string{
		"http://localhost:49152/link/callback",
		"http://127.0.0.2:49152/link/callback",
		"http://[::ffff:127.0.0.1]:49152/link/callback",
		"http://[0:0:0:0:0:0:0:1]:49152/link/callback",
		"http://192.168.1.4:49152/link/callback",
		"https://127.0.0.1:49152/link/callback",
		"https://client.example/callback",
		"http://127.0.0.1/link/callback",
		"http://127.0.0.1:49152/link/callback?code=old",
		"http://user@127.0.0.1:49152/link/callback",
		"http://127.0.0.1:49152/" + strings.Repeat("x", maxRedirectLength),
	} {
		candidate := base
		candidate.RedirectURI = callback
		if _, err := validateAuthorization(candidate); !errors.Is(err, ErrInvalidRedirect) {
			t.Errorf("callback %q error = %v, want refusal", callback, err)
		}
	}
}

func testCapabilities() Capabilities {
	return Capabilities{
		AppVersion: "2.4.0", ProtocolVersion: 1,
		Declared:        []string{"paper-lantern:install", "paper-lantern:sync"},
		AcceptedFormats: []string{"character-card-v3", "lorebook-v2"},
	}
}

func testStart(permissions ...Permission) StartInput {
	return StartInput{
		AppName: "Paper Lantern", Name: "studio workstation",
		Capabilities: testCapabilities(), Permissions: permissions,
	}
}
