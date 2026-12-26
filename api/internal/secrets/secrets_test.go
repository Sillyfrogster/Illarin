package secrets

import (
	"bytes"
	"testing"
)

func testKey(t *testing.T, fill byte) Key {
	t.Helper()
	key, err := NewKey(bytes.Repeat([]byte{fill}, KeyBytes))
	if err != nil {
		t.Fatalf("new key: %v", err)
	}
	return key
}

func TestSealedValueOpens(t *testing.T) {
	t.Parallel()
	key, secret := testKey(t, 7), []byte("whsec_abc")
	first, err := key.Seal(secret)
	if err != nil {
		t.Fatalf("seal: %v", err)
	}
	second, err := key.Seal(secret)
	if err != nil {
		t.Fatalf("seal again: %v", err)
	}
	if bytes.Contains(first, secret) || bytes.Equal(first, second) {
		t.Error("the sealed bytes show the value or repeat")
	}
	if opened, err := key.Open(first); err != nil || !bytes.Equal(opened, secret) {
		t.Errorf("opened = %q, %v", opened, err)
	}
}

func TestOpenRefusesBadInput(t *testing.T) {
	t.Parallel()
	key := testKey(t, 7)
	sealed, err := key.Seal([]byte("whsec_abc"))
	if err != nil {
		t.Fatalf("seal: %v", err)
	}
	if _, err := testKey(t, 9).Open(sealed); err == nil {
		t.Error("a different key opened the value")
	}
	if _, err := key.Open([]byte{1, 2, 3}); err == nil {
		t.Error("a value too short to hold a nonce opened")
	}
	sealed[len(sealed)-1] ^= 0xff
	if _, err := key.Open(sealed); err == nil {
		t.Error("tampered bytes opened")
	}
}

func TestKeyMustBe32Bytes(t *testing.T) {
	t.Parallel()
	for _, length := range []int{0, 16, 31, 33, 64} {
		if _, err := NewKey(bytes.Repeat([]byte{1}, length)); err == nil {
			t.Errorf("a %d-byte key was accepted", length)
		}
	}
}
