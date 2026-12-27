package support

import (
	"context"
	"crypto/hmac"
	"crypto/md5"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	stateCookie    = "illarin_patreon_state"
	stateLifetime  = 10 * time.Minute
	noticeMaxBytes = 1 << 20
	personScope    = "identity"
	pageScope      = "campaigns campaigns.members"
	notSetUp       = "Patreon isn't available right now."
)

var errOtherAccount = errors.New("the sign-in at Patreon was started by another account")

type patreonState struct {
	Account uuid.UUID `json:"patreonFor"`
	Page    bool      `json:"page"`
	Expires time.Time `json:"expires"`
}

func mayConnect(c *gin.Context, page bool) (api.Account, bool) {
	if page {
		return api.Owner(c, "connect Illarin's Patreon page")
	}
	return api.SignedIn(c, "connecting Patreon")
}

func (h *Handlers) BeginPatreon(c *gin.Context) {
	page := c.Query("for") == "page"
	current, ok := mayConnect(c, page)
	if !ok {
		return
	}
	patreon := h.support.patreon
	if patreon == nil {
		api.Refuse(c, http.StatusServiceUnavailable, notSetUp)
		return
	}
	state := patreonState{Account: current.ID, Page: page, Expires: time.Now().Add(stateLifetime)}
	sealed, err := patreon.sealState(state)
	if err != nil {
		api.Fail(c, err, "Patreon didn't open. Try again.")
		return
	}
	scope := personScope
	if page {
		scope = pageScope
	}
	api.SetCookie(c, stateCookie, sealed, state.Expires)
	c.Redirect(http.StatusSeeOther, patreon.signInAddress(sealed, scope))
}

func (h *Handlers) CompletePatreon(c *gin.Context) {
	patreon := h.support.patreon
	if patreon == nil {
		api.Refuse(c, http.StatusServiceUnavailable, notSetUp)
		return
	}
	kept, _ := c.Cookie(stateCookie)
	api.ClearCookie(c, stateCookie)
	state, ok := patreon.openState(kept)
	if !ok || kept != c.Query("state") || time.Now().After(state.Expires) {
		c.Redirect(http.StatusSeeOther, "/settings?patreon=failed")
		return
	}
	current, ok := mayConnect(c, state.Page)
	if !ok {
		return
	}
	back := "/settings"
	if state.Page {
		back = "/staff/support"
	}
	code := c.Query("code")
	if code == "" {
		c.Redirect(http.StatusSeeOther, back)
		return
	}
	err := errOtherAccount
	if state.Account == current.ID && state.Page {
		err = h.support.connectPage(c.Request.Context(), code)
	} else if state.Account == current.ID {
		err = h.support.connectPerson(c.Request.Context(), current.ID, code)
	}
	outcome := "connected"
	if err != nil {
		api.Noted(c, err, "Patreon wasn't connected.")
		outcome = "failed"
	}
	c.Redirect(http.StatusSeeOther, back+"?patreon="+outcome)
}

func (h *Handlers) DisconnectPatreon(c *gin.Context) {
	current, ok := api.SignedIn(c, "disconnecting Patreon")
	if !ok {
		return
	}
	if err := h.support.disconnect(c.Request.Context(), current.ID); err != nil {
		api.Fail(c, err, "Patreon wasn't disconnected. Try again.")
		return
	}
	c.Status(http.StatusNoContent)
}

// a notice only says that something changed
func (h *Handlers) TakeNotice(c *gin.Context) {
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, noticeMaxBytes))
	if err != nil || !h.support.patreon.signed(body, c.GetHeader("X-Patreon-Signature")) {
		api.Refuse(c, http.StatusUnauthorized, "That notice isn't signed by Patreon.")
		return
	}
	h.support.lookSoon()
	c.Status(http.StatusNoContent)
}

func (p *patreon) signed(body []byte, signature string) bool {
	if p == nil || p.NoticeSecret == "" {
		return false
	}
	given, err := hex.DecodeString(signature)
	mac := hmac.New(md5.New, []byte(p.NoticeSecret))
	mac.Write(body)
	return err == nil && hmac.Equal(given, mac.Sum(nil))
}

func (p *patreon) sealState(state patreonState) (string, error) {
	plain, err := json.Marshal(state)
	if err != nil {
		return "", fmt.Errorf("seal the Patreon sign-in: %w", err)
	}
	sealed, err := p.Sealing.Seal(plain)
	if err != nil {
		return "", fmt.Errorf("seal the Patreon sign-in: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(sealed), nil
}

func (p *patreon) openState(given string) (patreonState, bool) {
	var state patreonState
	sealed, err := base64.RawURLEncoding.DecodeString(given)
	if err != nil {
		return state, false
	}
	plain, err := p.Sealing.Open(sealed)
	if err != nil || json.Unmarshal(plain, &state) != nil {
		return state, false
	}
	return state, true
}

func (s *Service) connectPage(ctx context.Context, code string) error {
	tokens, err := s.patreon.exchange(ctx, code)
	if err != nil {
		return err
	}
	campaign, err := s.patreon.campaign(ctx, tokens.Access)
	if err != nil {
		return err
	}
	if campaign == "" {
		return errors.New("that Patreon account has no page")
	}
	if err := s.keepPage(ctx, campaign, tokens); err != nil {
		return err
	}
	s.lookSoon()
	return nil
}

func (s *Service) connectPerson(ctx context.Context, account uuid.UUID, code string) error {
	tokens, err := s.patreon.exchange(ctx, code)
	if err != nil {
		return err
	}
	person, err := s.patreon.person(ctx, tokens.Access)
	if err != nil {
		return err
	}
	if err := s.connect(ctx, account, person); err != nil {
		return err
	}
	s.lookSoon()
	return nil
}

func (s *Service) connect(ctx context.Context, account uuid.UUID, person string) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			update patreon_accounts set disconnected_on = $3 where user_id = $1 and id <> $2 and disconnected_on is null
		`, account, person, s.now().UTC()); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `
			insert into patreon_accounts (id, user_id) values ($1, $2)
			on conflict (id) do update set user_id = excluded.user_id, disconnected_on = null
		`, person, account)
		return err
	})
	if err != nil {
		return fmt.Errorf("connect a Patreon account: %w", err)
	}
	return nil
}

func (s *Service) disconnect(ctx context.Context, account uuid.UUID) error {
	if _, err := s.pool.Exec(ctx, `
		update patreon_accounts set disconnected_on = $2 where user_id = $1 and disconnected_on is null
	`, account, s.now().UTC()); err != nil {
		return fmt.Errorf("disconnect a Patreon account: %w", err)
	}
	return nil
}
