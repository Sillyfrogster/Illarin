// Package outside reads from other sites without letting an address reach this server's own network
package outside

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/media"
)

var (
	ErrAddress     = errors.New("an address outside can't be opened")
	ErrNotAPicture = errors.New("the address holds no picture")
	ErrTooLarge    = errors.New("the picture is too large")
)

const (
	dialTimeout = 5 * time.Second
	readTimeout = 30 * time.Second
	redirects   = 5
)

// ranges a public name can still point at, beyond the ones netip already calls private
var reserved = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("64:ff9b::/96"),
	netip.MustParsePrefix("64:ff9b:1::/48"),
	netip.MustParsePrefix("2002::/16"),
}

func public(ip netip.Addr) bool {
	ip = ip.Unmap()
	if !ip.IsValid() || !ip.IsGlobalUnicast() || ip.IsPrivate() {
		return false
	}
	for _, prefix := range reserved {
		if prefix.Contains(ip) {
			return false
		}
	}
	return true
}

// Client dials public addresses only, and follows a redirect only where allowed says so
func Client(allowed func(*url.URL) bool) *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	transport.DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(address)
		if err != nil {
			return nil, err
		}
		ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
		if err != nil {
			return nil, err
		}
		for _, ip := range ips {
			if public(ip) {
				// the checked address is the one dialed, so the name can't change its answer in between
				return (&net.Dialer{Timeout: dialTimeout}).DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
			}
		}
		return nil, fmt.Errorf("%w: %s has no public address", ErrAddress, host)
	}
	return &http.Client{
		Timeout: readTimeout, Transport: transport,
		CheckRedirect: func(request *http.Request, via []*http.Request) error {
			if len(via) >= redirects || !allowed(request.URL) {
				return fmt.Errorf("%w: redirected to %s", ErrAddress, request.URL.Hostname())
			}
			request.Header.Del("Authorization")
			return nil
		},
	}
}

func web(address *url.URL) bool {
	return (address.Scheme == "https" || address.Scheme == "http") &&
		address.Hostname() != "" && address.User == nil && address.Port() == ""
}

type Pictures struct{ http *http.Client }

func NewPictures() Pictures { return Pictures{http: Client(web)} }

var kinds = map[string]bool{
	"image/png": true, "image/jpeg": true, "image/gif": true, "image/webp": true, media.AVIF: true,
}

// Read answers a picture's bytes and kind, judged by its bytes and not by what the other site says
func (p Pictures) Read(ctx context.Context, address string, limit int64) ([]byte, string, error) {
	parsed, err := url.Parse(strings.TrimSpace(address))
	if err != nil || !web(parsed) {
		return nil, "", ErrAddress
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		return nil, "", ErrAddress
	}
	request.Header.Set("Accept", "image/png,image/jpeg,image/webp,image/gif,image/avif")
	request.Header.Set("User-Agent", "Illarin")
	response, err := p.http.Do(request)
	if err != nil {
		return nil, "", fmt.Errorf("%w: %w", ErrAddress, err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, "", fmt.Errorf("%w: answered %d", ErrAddress, response.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(response.Body, limit+1))
	if err != nil {
		return nil, "", fmt.Errorf("%w: %w", ErrAddress, err)
	}
	if int64(len(body)) > limit {
		return nil, "", ErrTooLarge
	}
	kind := media.TypeOf(body)
	if !kinds[kind] {
		return nil, "", ErrNotAPicture
	}
	return body, kind, nil
}
