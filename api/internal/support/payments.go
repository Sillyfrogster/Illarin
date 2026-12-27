package support

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	priceCents    = 300
	monthsInYear  = 12
	readEvery     = 24 * time.Hour
	retryAfter    = time.Hour
	noticeDelay   = 5 * time.Second
	readTimeout   = 2 * time.Minute
	refreshBefore = 48 * time.Hour
)

type payment struct {
	id        string
	startsOn  time.Time
	months    int
	cents     int
	partly    bool
	takenBack bool
}

// a first payment is marked only in pledge_payment_status
func (e patreonEvent) paid() bool {
	switch e.Payment {
	case "Paid", "Partially Refunded", "Refund Pending", "Refund Declined":
		return true
	case "":
		return e.FirstPayment == "valid" && (e.Type == "pledge_start" || e.Type == "subscription")
	}
	return false
}

func (e patreonEvent) declined() bool {
	return e.Payment == "Declined" || e.Payment == "" && e.FirstPayment == "declined"
}

func (e patreonEvent) takenBack() bool {
	return slices.Contains([]string{"Refunded", "Refunded by Patreon", "Fraud"}, e.Payment) || e.FirstPayment == "fraud"
}

// a late payment starts on the day its card first failed
func (m patreonMember) payments() []payment {
	events := slices.Clone(m.Events)
	slices.SortStableFunc(events, func(a, b patreonEvent) int { return a.Date.Compare(b.Date) })
	found := []payment{}
	var newest patreonEvent
	var failedOn time.Time
	for _, event := range events {
		day := event.Date.UTC().Truncate(24 * time.Hour)
		if event.Type == "pledge_start" || event.Type == "pledge_delete" || !day.Before(failedOn.AddDate(0, 1, 0)) {
			failedOn = time.Time{}
		}
		if event.Type == "pledge_delete" {
			continue
		}
		if event.declined() && failedOn.IsZero() {
			failedOn = day
		}
		if event.Cents <= 0 || !event.paid() && !event.takenBack() {
			continue
		}
		if failedOn.IsZero() {
			failedOn = day
		}
		found = append(found, payment{
			id: event.ID, startsOn: failedOn, months: 1, cents: event.dollarCents(1),
			partly: event.Payment == "Partially Refunded", takenBack: event.takenBack(),
		})
		newest, failedOn = event, time.Time{}
	}
	if len(found) > 0 && m.paidForYear(newest) {
		last := &found[len(found)-1]
		last.months, last.cents = monthsInYear, newest.dollarCents(monthsInYear)
	}
	return found
}

// someone who just changed to yearly may have paid only a month so far
func (m patreonMember) paidForYear(newest patreonEvent) bool {
	if m.Cadence != monthsInYear {
		return false
	}
	if m.NextCharge.After(newest.Date) {
		return m.NextCharge.After(newest.Date.AddDate(0, 2, 0))
	}
	return newest.dollarCents(monthsInYear) >= priceCents*monthsInYear
}

// Patreon never tells what other currencies are worth in dollars
func (e patreonEvent) dollarCents(months int) int {
	if e.Currency == "" || e.Currency == "USD" || e.Tier == "" {
		return e.Cents
	}
	return priceCents * months
}

// Patreon tells that part was refunded but not how much
func (p payment) refunded(today time.Time) int {
	if !p.partly {
		return 0
	}
	left := 0
	for n := range p.months {
		if p.startsOn.AddDate(0, n, 0).After(today) {
			left++
		}
	}
	return max(1, p.cents*left/p.months)
}

func (s *Service) lookSoon() {
	select {
	case s.nudged <- struct{}{}:
	default:
	}
}

func (s *Service) Run(ctx context.Context, report func(error)) {
	if s.patreon == nil {
		return
	}
	next := time.NewTimer(0)
	defer next.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-next.C:
		case <-s.nudged:
			select {
			case <-ctx.Done():
				return
			case <-time.After(noticeDelay):
			}
		}
		wait := readEvery
		if err := s.readPatreon(ctx); err != nil && ctx.Err() == nil {
			report(err)
			wait = retryAfter
		}
		next.Reset(wait)
	}
}

func (s *Service) readPatreon(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, readTimeout)
	defer cancel()
	campaign, token, err := s.pageToken(ctx, false)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	members, err := s.patreon.members(ctx, token, campaign)
	if errors.Is(err, errTokenRefused) {
		if campaign, token, err = s.pageToken(ctx, true); err != nil {
			return err
		}
		members, err = s.patreon.members(ctx, token, campaign)
	}
	if err != nil {
		return err
	}
	return s.keepPayments(ctx, members)
}

// each refresh token works once
func (s *Service) pageToken(ctx context.Context, renew bool) (campaign, token string, err error) {
	var sealed []byte
	var expires time.Time
	if err := s.pool.QueryRow(ctx, `select campaign_id, tokens, expires_at from patreon_page`).Scan(&campaign, &sealed, &expires); err != nil {
		return "", "", fmt.Errorf("read the Patreon page's token: %w", err)
	}
	plain, err := s.patreon.Sealing.Open(sealed)
	if err != nil {
		return "", "", fmt.Errorf("open the Patreon page's token: %w", err)
	}
	var tokens patreonTokens
	if err := json.Unmarshal(plain, &tokens); err != nil {
		return "", "", fmt.Errorf("open the Patreon page's token: %w", err)
	}
	if renew || expires.Before(s.now().Add(refreshBefore)) {
		if tokens, err = s.patreon.refresh(ctx, tokens.Refresh); err != nil {
			return "", "", err
		}
		if err := s.keepPage(context.WithoutCancel(ctx), campaign, tokens); err != nil {
			return "", "", err
		}
	}
	return campaign, tokens.Access, nil
}

func (s *Service) keepPage(ctx context.Context, campaign string, tokens patreonTokens) error {
	plain, err := json.Marshal(tokens)
	if err != nil {
		return fmt.Errorf("keep the Patreon page's token: %w", err)
	}
	sealed, err := s.patreon.Sealing.Seal(plain)
	if err != nil {
		return fmt.Errorf("keep the Patreon page's token: %w", err)
	}
	if _, err := s.pool.Exec(ctx, `
		insert into patreon_page (campaign_id, tokens, expires_at) values ($1, $2, $3)
		on conflict (singleton) do update set campaign_id = excluded.campaign_id, tokens = excluded.tokens, expires_at = excluded.expires_at
	`, campaign, sealed, s.now().Add(time.Duration(tokens.Seconds)*time.Second)); err != nil {
		return fmt.Errorf("keep the Patreon page's token: %w", err)
	}
	return nil
}

func (s *Service) keepPayments(ctx context.Context, members []patreonMember) error {
	today := s.now().UTC().Truncate(24 * time.Hour)
	changes := &pgx.Batch{}
	unnamed := 0
	for _, member := range members {
		payments := member.payments()
		if len(payments) == 0 {
			changes.Queue(`update patreon_accounts set standing = $2 where id = $1`, member.Account, member.Standing)
			continue
		}
		if member.Account == "" {
			unnamed++
			continue
		}
		if payments[len(payments)-1].takenBack {
			member.Standing = PatreonStandingStopped
		}
		changes.Queue(`insert into patreon_accounts (id, standing) values ($1, $2)
			on conflict (id) do update set standing = excluded.standing`, member.Account, member.Standing)
		for _, one := range payments {
			if one.takenBack {
				changes.Queue(`update support_payments set refunded_on = coalesce(refunded_on, greatest($2::date, starts_on)), refunded_cents = cents
					where id = $1 and refunded_cents < cents`, one.id, today)
				continue
			}
			changes.Queue(`
				insert into support_payments as kept (id, patreon_id, starts_on, months, cents, refunded_on, refunded_cents)
				values ($1, $2, $3::date, $4, $5, case when $6 > 0 then greatest($7::date, $3::date) end, $6)
				on conflict (id) do update set months = greatest(kept.months, excluded.months),
				       refunded_on = case when (kept.refunded_cents = 0) = (excluded.refunded_cents = 0) then kept.refunded_on else excluded.refunded_on end,
				       refunded_cents = case when (kept.refunded_cents = 0) = (excluded.refunded_cents = 0) then kept.refunded_cents
				                             else least(excluded.refunded_cents, kept.cents) end
			`, one.id, member.Account, one.startsOn, one.months, one.cents, one.refunded(today), today)
		}
	}
	changes.Queue(`update patreon_page set read_at = $1`, s.now())
	if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return tx.SendBatch(ctx, changes).Close() }); err != nil {
		return fmt.Errorf("keep payments from Patreon: %w", err)
	}
	if unnamed > 0 {
		return fmt.Errorf("Patreon listed payments from %d people without their account", unnamed)
	}
	return nil
}
