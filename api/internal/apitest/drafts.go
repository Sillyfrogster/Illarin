package apitest

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func FetchStartedWork(
	t *testing.T,
	r http.Handler,
	session *http.Cookie,
	workID string,
) StartedWork {
	t.Helper()
	response := Send(t, r, Authorized(
		httptest.NewRequest(http.MethodGet, "/v1/works/"+workID+"?draftedChanges=true", nil), session,
	))
	if response.Code != http.StatusOK {
		t.Fatalf("read saved asset status = %d, want 200: %s", response.Code, response.Body.String())
	}
	var saved StartedWork
	if err := json.Unmarshal(response.Body.Bytes(), &saved); err != nil {
		t.Fatalf("decode saved asset: %v", err)
	}
	return saved
}

func PrivatePromptCount(t *testing.T, pool *pgxpool.Pool, workID string) int {
	t.Helper()
	var payloads int
	err := pool.QueryRow(context.Background(), `
		SELECT count(*) FROM work_private_prompts WHERE version_id = working_of($1)
	`, workID).Scan(&payloads)
	if err != nil {
		t.Fatalf("count private prompt rows: %v", err)
	}
	return payloads
}
