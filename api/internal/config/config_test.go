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

func TestLoadRefusesBadKeys(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://localhost/illarin_dev")
	t.Setenv("UPLOADS_DIR", "/tmp/uploads")
	setLinkingKey(t)
	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load with 32-byte keys: %v", err)
	}
	if !bytes.Equal(cfg.LinkingHMACKey, make([]byte, 32)) || len(cfg.IntegrationSecretKey) != 32 {
		t.Error("the keys were not decoded")
	}

	for name, good := range map[string]string{
		"LINKING_HMAC_KEY": linkingKey, "PUBLICATION_SECRET_KEY": integrationKey,
	} {
		for _, bad := range []string{"", good + "=", good[:42]} {
			t.Setenv(name, bad)
			if _, err := Load(); err == nil {
				t.Errorf("Load accepted %q as %s", bad, name)
			}
		}
		t.Setenv(name, good)
	}

	t.Setenv("PUBLICATION_SECRET_KEY", linkingKey)
	if _, err := Load(); err == nil {
		t.Error("Load accepted one key doing two jobs")
	}
}

func TestProductionNeedsEmailSettings(t *testing.T) {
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
