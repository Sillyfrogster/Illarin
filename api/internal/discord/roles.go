package discord

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	roleInterval = 5 * time.Minute
	longestWait  = time.Minute
)

type RoleSettings struct {
	BotToken string
	ServerID string
	RoleID   string
	Endpoint string
}

type Roles struct {
	pool     *pgxpool.Pool
	settings RoleSettings
	http     *http.Client
}

func NewRoles(pool *pgxpool.Pool, settings RoleSettings) *Roles {
	if settings.Endpoint == "" {
		settings.Endpoint = "https://discord.com/api/v10"
	}
	return &Roles{pool: pool, settings: settings, http: &http.Client{Timeout: 10 * time.Second}}
}

func (r *Roles) Run(ctx context.Context, report func(error)) {
	if r.settings.BotToken == "" {
		return
	}
	ticker := time.NewTicker(roleInterval)
	defer ticker.Stop()
	for {
		if err := r.Settle(ctx); err != nil && ctx.Err() == nil {
			report(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// one member's refusal says nothing about the others
var errRefused = errors.New("Discord refused a role change")

type roleChange struct {
	DiscordID string
	Give      bool
}

// people join, leave and come back without Discord telling us
func (r *Roles) Settle(ctx context.Context) error {
	rows, err := r.pool.Query(ctx, `
		with entitled as (
			select identity.subject as discord_id
			  from oauth_identities identity join supporters one on one.user_id = identity.user_id
			 where identity.provider = 'discord' and one.active
		)
		select discord_id, true from entitled left join discord_roles known using (discord_id)
		 where known.tried_at is null
		    or known.tried_at < now() - case when known.held then interval '1 day' else interval '1 hour' end
		union all
		select discord_id, false from discord_roles where discord_id not in (select discord_id from entitled)
		 order by 2
	`)
	if err != nil {
		return fmt.Errorf("read whose Discord role changes: %w", err)
	}
	changes, err := pgx.CollectRows(rows, pgx.RowToStructByPos[roleChange])
	if err != nil {
		return fmt.Errorf("read whose Discord role changes: %w", err)
	}
	var refused error
	for _, change := range changes {
		held, err := r.change(ctx, change)
		if errors.Is(err, errRefused) {
			refused = err
			if !change.Give {
				continue
			}
		} else if err != nil {
			return err
		}
		if change.Give {
			_, err = r.pool.Exec(ctx, `
				insert into discord_roles (discord_id, held, tried_at) values ($1, $2, now())
				on conflict (discord_id) do update set held = excluded.held, tried_at = excluded.tried_at
			`, change.DiscordID, held)
		} else {
			_, err = r.pool.Exec(ctx, `delete from discord_roles where discord_id = $1`, change.DiscordID)
		}
		if err != nil {
			return fmt.Errorf("keep whose Discord role changed: %w", err)
		}
	}
	return refused
}

// false for someone outside the server
func (r *Roles) change(ctx context.Context, change roleChange) (bool, error) {
	method := http.MethodDelete
	if change.Give {
		method = http.MethodPut
	}
	address := fmt.Sprintf("%s/guilds/%s/members/%s/roles/%s", r.settings.Endpoint,
		url.PathEscape(r.settings.ServerID), url.PathEscape(change.DiscordID), url.PathEscape(r.settings.RoleID))
	for {
		request, err := http.NewRequestWithContext(ctx, method, address, nil)
		if err != nil {
			return false, fmt.Errorf("build a Discord role request: %w", err)
		}
		request.Header.Set("Authorization", "Bot "+r.settings.BotToken)
		response, err := r.http.Do(request)
		if err != nil {
			return false, fmt.Errorf("reach Discord to change a role: %w", withoutAddress(err))
		}
		var answer struct {
			Code       int     `json:"code"`
			RetryAfter float64 `json:"retry_after"`
		}
		_ = json.NewDecoder(io.LimitReader(response.Body, maxResponseBytes)).Decode(&answer)
		response.Body.Close()
		switch {
		case response.StatusCode == http.StatusNoContent:
			return true, nil
		case response.StatusCode == http.StatusNotFound && (answer.Code == unknownMember || answer.Code == unknownUser):
			return false, nil
		case response.StatusCode == http.StatusUnauthorized || response.StatusCode == http.StatusForbidden:
			return false, fmt.Errorf("Discord does not let the bot change roles, code %d", answer.Code)
		case response.StatusCode != http.StatusTooManyRequests:
			return false, fmt.Errorf("%w with status %d and code %d", errRefused, response.StatusCode, answer.Code)
		}
		wait := time.Duration(answer.RetryAfter * float64(time.Second))
		if wait > longestWait {
			return false, fmt.Errorf("Discord asked to wait %s before changing roles", wait)
		}
		select {
		case <-ctx.Done():
			return false, ctx.Err()
		case <-time.After(max(wait, time.Second)):
		}
	}
}

// Discord's codes for a stranger to the server and a deleted account
const (
	unknownMember = 10007
	unknownUser   = 10013
)

// the address in a failed request names a member
func withoutAddress(err error) error {
	if failed, ok := err.(*url.Error); ok {
		return failed.Err
	}
	return err
}
