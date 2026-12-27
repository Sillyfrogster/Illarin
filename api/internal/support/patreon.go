package support

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/secrets"
)

const (
	patreonAddress  = "https://www.patreon.com"
	maxAnswerBytes  = 32 << 20
	membersInAnswer = "500"
)

var errTokenRefused = errors.New("Patreon refused the token")

type PatreonSettings struct {
	ClientID     string
	ClientSecret string
	NoticeSecret string
	SiteURL      string
	Address      string
	Sealing      secrets.Key
}

type patreon struct {
	PatreonSettings
	http *http.Client
}

func newPatreon(settings PatreonSettings) *patreon {
	if settings.ClientID == "" {
		return nil
	}
	if settings.Address == "" {
		settings.Address = patreonAddress
	}
	return &patreon{PatreonSettings: settings, http: &http.Client{Timeout: 15 * time.Second}}
}

type patreonTokens struct {
	Access  string `json:"access_token"`
	Refresh string `json:"refresh_token"`
	Seconds int    `json:"expires_in"`
}

func (p *patreon) returnAddress() string {
	return strings.TrimRight(p.SiteURL, "/") + "/api/v1/auth/patreon/callback"
}

func (p *patreon) signInAddress(state, scope string) string {
	return p.Address + "/oauth2/authorize?" + url.Values{
		"response_type": {"code"}, "client_id": {p.ClientID}, "redirect_uri": {p.returnAddress()},
		"scope": {scope}, "state": {state},
	}.Encode()
}

func (p *patreon) exchange(ctx context.Context, code string) (patreonTokens, error) {
	return p.tokens(ctx, url.Values{
		"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {p.returnAddress()},
	})
}

func (p *patreon) refresh(ctx context.Context, token string) (patreonTokens, error) {
	return p.tokens(ctx, url.Values{"grant_type": {"refresh_token"}, "refresh_token": {token}})
}

func (p *patreon) tokens(ctx context.Context, form url.Values) (patreonTokens, error) {
	form.Set("client_id", p.ClientID)
	form.Set("client_secret", p.ClientSecret)
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, p.Address+"/api/oauth2/token", strings.NewReader(form.Encode()))
	if err != nil {
		return patreonTokens{}, fmt.Errorf("ask Patreon for a token: %w", err)
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	var found patreonTokens
	if err := p.answer(request, &found); err != nil {
		return patreonTokens{}, fmt.Errorf("ask Patreon for a token: %w", err)
	}
	if found.Access == "" {
		return patreonTokens{}, errors.New("Patreon answered without a token")
	}
	return found, nil
}

func (p *patreon) get(ctx context.Context, token, path string, query url.Values, into any) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, p.Address+"/api/oauth2/v2"+path+"?"+query.Encode(), nil)
	if err != nil {
		return fmt.Errorf("read %s from Patreon: %w", path, err)
	}
	request.Header.Set("Authorization", "Bearer "+token)
	if err := p.answer(request, into); err != nil {
		return fmt.Errorf("read %s from Patreon: %w", path, err)
	}
	return nil
}

// Patreon answers 403 to a request without a User-Agent
func (p *patreon) answer(request *http.Request, into any) error {
	request.Header.Set("User-Agent", "Illarin")
	response, err := p.http.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode == http.StatusUnauthorized {
		return errTokenRefused
	}
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("Patreon answered %d", response.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(response.Body, maxAnswerBytes)).Decode(into)
}

type patreonRef struct {
	ID   string `json:"id"`
	Type string `json:"type"`
}

func (p *patreon) person(ctx context.Context, token string) (string, error) {
	var found struct {
		Data patreonRef `json:"data"`
	}
	if err := p.get(ctx, token, "/identity", url.Values{}, &found); err != nil {
		return "", err
	}
	if found.Data.ID == "" {
		return "", errors.New("Patreon answered without an account")
	}
	return found.Data.ID, nil
}

// empty when the account has no page
func (p *patreon) campaign(ctx context.Context, token string) (string, error) {
	var found struct {
		Data []patreonRef `json:"data"`
	}
	if err := p.get(ctx, token, "/campaigns", url.Values{}, &found); err != nil || len(found.Data) == 0 {
		return "", err
	}
	return found.Data[0].ID, nil
}

type patreonMember struct {
	Account    string
	Standing   PatreonStanding
	Cadence    int
	NextCharge time.Time
	Events     []patreonEvent
}

type patreonEvent struct {
	ID           string    `json:"-"`
	Type         string    `json:"type"`
	Date         time.Time `json:"date"`
	Cents        int       `json:"amount_cents"`
	Currency     string    `json:"currency_code"`
	Tier         string    `json:"tier_id"`
	Payment      string    `json:"payment_status"`
	FirstPayment string    `json:"pledge_payment_status"`
}

type membersAnswer struct {
	Data []struct {
		Attributes struct {
			Status     string          `json:"patron_status"`
			Cadence    json.RawMessage `json:"pledge_cadence"`
			NextCharge *time.Time      `json:"next_charge_date"`
		} `json:"attributes"`
		Relationships struct {
			User struct {
				Data patreonRef `json:"data"`
			} `json:"user"`
			History struct {
				Data []patreonRef `json:"data"`
			} `json:"pledge_history"`
		} `json:"relationships"`
	} `json:"data"`
	Included []struct {
		patreonRef
		Attributes json.RawMessage `json:"attributes"`
	} `json:"included"`
	Meta struct {
		Pagination struct {
			Cursors struct {
				Next string `json:"next"`
			} `json:"cursors"`
		} `json:"pagination"`
	} `json:"meta"`
}

func (p *patreon) members(ctx context.Context, token, campaign string) ([]patreonMember, error) {
	query := url.Values{
		"include":              {"user,pledge_history"},
		"fields[member]":       {"patron_status,pledge_cadence,next_charge_date"},
		"fields[pledge-event]": {"type,date,amount_cents,currency_code,tier_id,payment_status,pledge_payment_status"},
		"page[count]":          {membersInAnswer},
	}
	members := []patreonMember{}
	for {
		var found membersAnswer
		if err := p.get(ctx, token, "/campaigns/"+url.PathEscape(campaign)+"/members", query, &found); err != nil {
			return nil, err
		}
		attributes := map[patreonRef]json.RawMessage{}
		for _, one := range found.Included {
			attributes[one.patreonRef] = one.Attributes
		}
		for _, one := range found.Data {
			cadence, _ := strconv.Atoi(strings.Trim(string(one.Attributes.Cadence), `"`))
			member := patreonMember{
				Account: one.Relationships.User.Data.ID, Standing: standingOf(one.Attributes.Status), Cadence: cadence,
			}
			if next := one.Attributes.NextCharge; next != nil {
				member.NextCharge = *next
			}
			for _, ref := range one.Relationships.History.Data {
				raw, listed := attributes[ref]
				if !listed {
					continue
				}
				event := patreonEvent{ID: ref.ID}
				if err := json.Unmarshal(raw, &event); err != nil {
					return nil, fmt.Errorf("read a payment from Patreon: %w", err)
				}
				member.Events = append(member.Events, event)
			}
			members = append(members, member)
		}
		next := found.Meta.Pagination.Cursors.Next
		if next == "" || next == query.Get("page[cursor]") {
			return members, nil
		}
		query.Set("page[cursor]", next)
	}
}

func standingOf(status string) PatreonStanding {
	switch status {
	case "active_patron":
		return PatreonStandingPaying
	case "declined_patron":
		return PatreonStandingDeclined
	}
	return PatreonStandingStopped
}
