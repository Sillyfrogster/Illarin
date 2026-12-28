package discord

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/google/uuid"
)

func TestRoleFollowsSupport(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	run := func(sql string, values ...any) {
		t.Helper()
		if _, err := pool.Exec(t.Context(), sql, values...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	for handle, discordID := range map[string]string{"supporter": "11", "outside": "22", "visitor": "33"} {
		id := uuid.New()
		run(`insert into users (id, username) values ($1, $2)`, id, handle)
		run(`insert into oauth_identities (user_id, provider, subject) values ($1, 'discord', $2)`, id, discordID)
		if handle != "visitor" {
			run(`insert into given_support (user_id, starts_on) values ($1, current_date - 40)`, id)
		}
	}
	var asked []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.Method+" "+r.URL.Path)
		if r.Header.Get("Authorization") != "Bot secret" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.URL.Path == "/guilds/7/members/22/roles/8" {
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"code": 10007}`))
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	roles := NewRoles(pool, RoleSettings{BotToken: "secret", ServerID: "7", RoleID: "8", Endpoint: server.URL})
	settle := func(want ...string) {
		t.Helper()
		asked = nil
		if err := roles.Settle(t.Context()); err != nil {
			t.Fatal(err)
		}
		slices.Sort(asked)
		if !slices.Equal(asked, want) {
			t.Fatalf("asked Discord for %v, want %v", asked, want)
		}
	}
	settle("PUT /guilds/7/members/11/roles/8", "PUT /guilds/7/members/22/roles/8")
	settle()
	run(`delete from users where username = 'supporter'`)
	settle("DELETE /guilds/7/members/11/roles/8")
	settle()
}

func TestRefusedRoleSkipsOneMember(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	if _, err := pool.Exec(t.Context(), `insert into discord_roles (discord_id, held, tried_at) values ('44', true, now()), ('55', true, now())`); err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "/members/44/") {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	roles := NewRoles(pool, RoleSettings{BotToken: "secret", ServerID: "7", RoleID: "8", Endpoint: server.URL})
	if err := roles.Settle(t.Context()); !errors.Is(err, errRefused) {
		t.Fatalf("a refused role change answered %v", err)
	}
	var left string
	if err := pool.QueryRow(t.Context(), `select string_agg(discord_id, ',') from discord_roles`).Scan(&left); err != nil || left != "44" {
		t.Fatalf("members still to change are %q, %v, want 44", left, err)
	}
}
