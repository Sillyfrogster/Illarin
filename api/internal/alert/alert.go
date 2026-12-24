// Package alert tells staff about new reports and about things that break, on Discord and by email
package alert

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/integration/discord"
	"github.com/Sillyfrogster/Illarin/api/internal/secrets"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Kind string

const (
	Reports Kind = "reports"
	Trouble Kind = "trouble"
)

func (k Kind) Valid() bool { return k == Reports || k == Trouble }

type Via string

const (
	Discord Via = "discord"
	Email   Via = "email"
)

func (v Via) Valid() bool { return v == Discord || v == Email }

const (
	poll      = 5 * time.Second
	lease     = time.Minute
	maxTries  = 8
	keptFor   = 30 * 24 * time.Hour
	cleanedIn = time.Hour
)

var (
	ErrNotDiscord = discord.ErrNotACapability
	ErrNotEmail   = errors.New("not an email address")
	ErrNotSet     = errors.New("nothing is set to receive the alert")
	ErrNotTaken   = errors.New("the alert was not accepted")
)

// Alert is one message to staff; the same key is not posted twice in a day
type Alert struct {
	Kind  Kind
	Key   string
	Title string
	Line  string
	Path  string
}

type Channel struct {
	Kind    Kind
	Discord bool
	Email   string
}

type Service struct {
	pool    *pgxpool.Pool
	sealing secrets.Key
	client  *http.Client
	sender  account.EmailSender
	site    string
}

func NewService(
	pool *pgxpool.Pool, sealing secrets.Key, client *http.Client, sender account.EmailSender, site string,
) *Service {
	return &Service{pool: pool, sealing: sealing, client: client, sender: sender, site: strings.TrimRight(site, "/")}
}

// Queue posts an alert wherever its kind goes, once the caller's transaction commits
func Queue(ctx context.Context, q db.DBTX, one Alert) error {
	if _, err := q.Exec(ctx, `
		insert into alert_posts (kind, via, key, title, line, path)
		select channel.kind, way.via, $2, $3, $4, $5
		  from alert_channels channel
		 cross join lateral (
		       select 'discord' as via where channel.discord is not null
		        union all
		       select 'email' where channel.email is not null) way
		 where channel.kind = $1
		   and ($2 = '' or not exists (
		       select from alert_posts where key = $2 and created_at > now() - interval '1 day'))
	`, one.Kind, one.Key, one.Title, one.Line, one.Path); err != nil {
		return fmt.Errorf("queue an alert: %w", err)
	}
	return nil
}

func (s *Service) Channels(ctx context.Context) ([]Channel, error) {
	rows, err := s.pool.Query(ctx, `
		select kind, discord is not null, coalesce(email, '') from alert_channels order by kind
	`)
	if err != nil {
		return nil, fmt.Errorf("read the alert channels: %w", err)
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Channel])
}

// Set changes where alerts of a kind go; an empty address stops them there
func (s *Service) Set(ctx context.Context, tx pgx.Tx, kind Kind, via Via, raw string) error {
	address := strings.TrimSpace(raw)
	column, value := "email", any(nil)
	if via == Discord {
		column = "discord"
	}
	switch {
	case address == "":
	case via == Discord:
		capability, err := discord.ReadCapability(address)
		if err != nil {
			return ErrNotDiscord
		}
		if value, err = s.sealing.Seal([]byte(capability.URL)); err != nil {
			return fmt.Errorf("seal an alert address: %w", err)
		}
	default:
		parsed, err := mail.ParseAddress(address)
		if err != nil || parsed.Address != address {
			return ErrNotEmail
		}
		value = address
	}
	if _, err := tx.Exec(ctx, `update alert_channels set `+column+` = $2 where kind = $1`, kind, value); err != nil {
		return fmt.Errorf("save an alert address: %w", err)
	}
	return nil
}

// Test sends one message now and says whether it was accepted
func (s *Service) Test(ctx context.Context, kind Kind, via Via) error {
	title := "New reports will show up here"
	if kind == Trouble {
		title = "You'll hear here when something breaks"
	}
	return s.deliver(ctx, kind, via, Alert{Title: title, Line: "This is a test from the staff pages.", Path: "/staff/team"})
}

func (s *Service) deliver(ctx context.Context, kind Kind, via Via, one Alert) error {
	var sealed []byte
	var email *string
	if err := s.pool.QueryRow(ctx, `select discord, email from alert_channels where kind = $1`, kind).Scan(&sealed, &email); err != nil {
		return fmt.Errorf("read an alert address: %w", err)
	}
	link := s.site + one.Path
	if via == Email {
		if email == nil {
			return ErrNotSet
		}
		notice := account.Notice{Subject: one.Title, Line: one.Line, Action: "Open staff pages", Link: link}
		if err := s.sender.SendNotice(ctx, *email, notice); err != nil {
			return ErrNotTaken
		}
		return nil
	}
	if sealed == nil {
		return ErrNotSet
	}
	address, err := s.sealing.Open(sealed)
	if err != nil {
		return fmt.Errorf("open an alert address: %w", err)
	}
	body, err := discord.Announcement{
		Title: one.Title, Summary: one.Line, URL: link, At: time.Now(), Footer: discord.Site,
	}.Body()
	if err != nil {
		return err
	}
	if status := discord.Post(ctx, s.client, string(address), body); status < 200 || status >= 300 {
		return ErrNotTaken
	}
	return nil
}

// Run posts waiting alerts until the context ends
func (s *Service) Run(ctx context.Context, onError func(error)) {
	ticker := time.NewTicker(poll)
	defer ticker.Stop()
	var cleaned time.Time
	for {
		err := s.SendDue(ctx)
		if err == nil && time.Since(cleaned) > cleanedIn {
			cleaned = time.Now()
			_, err = s.pool.Exec(ctx, `delete from alert_posts where created_at < $1`, cleaned.Add(-keptFor))
		}
		if err != nil && ctx.Err() == nil {
			onError(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// SendDue makes one try at every alert that is due
func (s *Service) SendDue(ctx context.Context) error {
	for {
		var id uuid.UUID
		var via Via
		var one Alert
		var tries int
		err := s.pool.QueryRow(ctx, `
			update alert_posts set tries = tries + 1, due_at = now() + $1::interval
			 where id = (
			       select id from alert_posts
			        where sent_at is null and failed_at is null and due_at <= now()
			        order by due_at for update skip locked limit 1)
			returning id, kind, via, title, line, path, tries
		`, lease.String()).Scan(&id, &one.Kind, &via, &one.Title, &one.Line, &one.Path, &tries)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("take the next alert: %w", err)
		}
		sent := s.deliver(ctx, one.Kind, via, one)
		set := `sent_at = now()`
		if errors.Is(sent, ErrNotTaken) && tries < maxTries {
			set = fmt.Sprintf(`due_at = now() + interval '%d seconds'`, 15<<tries)
		} else if sent != nil {
			set = `failed_at = now()`
		}
		if _, err := s.pool.Exec(ctx, `update alert_posts set `+set+` where id = $1`, id); err != nil {
			return fmt.Errorf("settle an alert: %w", err)
		}
		if sent != nil && !errors.Is(sent, ErrNotTaken) && !errors.Is(sent, ErrNotSet) {
			return sent
		}
	}
}
