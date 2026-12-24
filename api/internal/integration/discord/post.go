package discord

import (
	"bytes"
	"context"
	"io"
	"net/http"
)

// Post answers Discord's status, or 0 when Discord could not be reached
func Post(ctx context.Context, client *http.Client, address string, body []byte) int {
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, address, bytes.NewReader(body))
	if err != nil {
		return 0
	}
	request.Header.Set("Content-Type", "application/json")
	answer, err := client.Do(request)
	if err != nil {
		return 0
	}
	defer answer.Body.Close()
	io.Copy(io.Discard, io.LimitReader(answer.Body, 64<<10))
	return answer.StatusCode
}
