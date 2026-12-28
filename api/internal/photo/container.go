package photo

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"time"
)

const (
	longestAnswer = 40 << 20
	longestWait   = 6 * time.Minute
)

var ErrRefused = errors.New("the theme could not be photographed")

type Shot struct {
	Screen string `json:"screen"`
	Device string `json:"device"`
	Mode   string `json:"mode"`
	Image  []byte `json:"image"`
}

// the container has no network, only this socket
type container struct {
	client *http.Client
}

func newContainer(socket string) *container {
	return &container{client: &http.Client{
		Timeout: longestWait,
		Transport: &http.Transport{
			DisableKeepAlives: true,
			DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
				return (&net.Dialer{}).DialContext(ctx, "unix", socket)
			},
		},
	}}
}

func (c *container) apps(ctx context.Context) (map[string]string, error) {
	var versions map[string]string
	err := c.ask(ctx, http.MethodGet, "/apps", nil, &versions)
	return versions, err
}

func (c *container) take(ctx context.Context, app string, theme []byte) ([]Shot, error) {
	var shots []Shot
	err := c.ask(ctx, http.MethodPost, "/photos/"+app, theme, &shots)
	return shots, err
}

func (c *container) ask(ctx context.Context, method, path string, body []byte, answer any) error {
	request, err := http.NewRequestWithContext(ctx, method, "http://photos"+path, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("ask for theme photos: %w", err)
	}
	response, err := c.client.Do(request)
	if err != nil {
		return fmt.Errorf("reach the photo container: %w", err)
	}
	defer response.Body.Close()
	said, err := io.ReadAll(io.LimitReader(response.Body, longestAnswer))
	if err != nil {
		return fmt.Errorf("read theme photos: %w", err)
	}
	switch {
	case response.StatusCode == http.StatusUnprocessableEntity:
		return fmt.Errorf("%w: %.300s", ErrRefused, said)
	case response.StatusCode != http.StatusOK:
		return fmt.Errorf("the photo container answered %s", response.Status)
	}
	if err := json.Unmarshal(said, answer); err != nil {
		return fmt.Errorf("read theme photos: %w", err)
	}
	return nil
}
