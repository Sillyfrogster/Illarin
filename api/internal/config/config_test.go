package config

import (
	"bytes"
	"testing"
)

const (
	linkingKey     = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
	integrationKey = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"
)

func setLinkingKey(t *testing.T) {
	t.Helper()
	t.Setenv("LINKING_HMAC_KEY", linkingKey)
	t.Setenv("PUBLICATION_SECRET_KEY", integrationKey)
}

func TestLoadRequiresAnExactUnpaddedIntegrationSecretKey(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/illarin_dev")
	t.Setenv("UPLOADS_DIR", "/tmp/uploads")
	t.Setenv("LINKING_HMAC_KEY", linkingKey)

	for _, key := range []string{
		"",
		"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB==",
		"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
	} {
		t.Setenv("PUBLICATION_SECRET_KEY", key)
		if _, err := Load(); err == nil {
			t.Errorf("Load accepted publication secret key %q", key)
		}
	}

	t.Setenv("PUBLICATION_SECRET_KEY", integrationKey)
	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load with a 32-byte key: %v", err)
	}
	if len(cfg.IntegrationSecretKey) != 32 {
		t.Errorf("IntegrationSecretKey is %d bytes, want 32", len(cfg.IntegrationSecretKey))
	}
}

func TestTheIntegrationSecretKeyCannotBeTheLinkingKey(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/illarin_dev")
	t.Setenv("UPLOADS_DIR", "/tmp/uploads")
	t.Setenv("LINKING_HMAC_KEY", linkingKey)
	t.Setenv("PUBLICATION_SECRET_KEY", linkingKey)

	if _, err := Load(); err == nil {
		t.Error("Load accepted one key doing two jobs")
	}
}

func TestLoadRequiresAnExactUnpaddedLinkingKey(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/illarin_dev")
	t.Setenv("UPLOADS_DIR", "/tmp/uploads")
	t.Setenv("PUBLICATION_SECRET_KEY", integrationKey)

	for _, key := range []string{
		"",
		"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==",
		"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
	} {
		t.Setenv("LINKING_HMAC_KEY", key)
		if _, err := Load(); err == nil {
			t.Errorf("Load accepted linking key %q", key)
		}
	}

	t.Setenv("LINKING_HMAC_KEY", linkingKey)
	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load with a 32-byte key: %v", err)
	}
	if len(cfg.LinkingHMACKey) != 32 || !bytes.Equal(cfg.LinkingHMACKey, make([]byte, 32)) {
		t.Errorf("decoded linking key has %d bytes or the wrong value", len(cfg.LinkingHMACKey))
	}
}

func TestReleaseRequiresAnAccountEmailTransport(t *testing.T) {
	setLinkingKey(t)
	t.Setenv("DATABASE_URL", "postgres://localhost/illarin_test")
	t.Setenv("UPLOADS_DIR", t.TempDir())
	for _, name := range []string{
		"SMTP_ADDR", "SMTP_FROM", "SMTP_USERNAME", "SMTP_PASSWORD",
		"MICROSOFT_365_TENANT_ID", "MICROSOFT_365_CLIENT_ID",
		"MICROSOFT_365_MAILBOX", "MICROSOFT_365_CLIENT_SECRET_FILE",
	} {
		t.Setenv(name, "")
	}
	t.Setenv("GIN_MODE", "release")
	if _, err := Load(); err == nil {
		t.Fatal("production accepted logging account email instead of sending it")
	}
	t.Setenv("SMTP_ADDR", "smtp.illarin.test:587")
	t.Setenv("SMTP_FROM", "mail@illarin.test")
	if _, err := Load(); err != nil {
		t.Fatalf("production with SMTP: %v", err)
	}
	t.Setenv("SMTP_ADDR", "")
	t.Setenv("SMTP_FROM", "")
	t.Setenv("GIN_MODE", "debug")
	if _, err := Load(); err != nil {
		t.Fatalf("local development with logged email: %v", err)
	}
}
