package outside

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
)

// a pasted address must never make the server read its own network
func TestOnlyPublicAddressesAreDialed(t *testing.T) {
	for _, address := range []string{
		"127.0.0.1", "10.0.0.8", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1",
		"0.1.2.3", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.8", "64:ff9b::7f00:1",
	} {
		if public(netip.MustParseAddr(address)) {
			t.Errorf("%s was called public", address)
		}
	}
	if !public(netip.MustParseAddr("93.184.216.34")) {
		t.Error("an ordinary address was refused")
	}
}

func TestAPictureOnThisMachineIsRefused(t *testing.T) {
	asked := false
	local := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { asked = true }))
	defer local.Close()
	for _, address := range []string{local.URL, "http://localhost/a.png", "file:///etc/passwd", "http://a:b@example.com/a.png"} {
		if _, _, err := NewPictures().Read(context.Background(), address, 1<<20); !errors.Is(err, ErrAddress) {
			t.Errorf("%s answered %v", address, err)
		}
	}
	if asked {
		t.Error("the server on this machine was asked")
	}
}
