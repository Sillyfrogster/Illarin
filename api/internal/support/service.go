package support

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	monthlyBill = 31_00
	mostAhead   = 3
)

var nameStyles = []NameStyle{
	NameStylePlain, NameStyleViolet, NameStyleDusk, NameStyleRose, NameStyleEmber, NameStyleGold, NameStyleMint, NameStyleFrost, NameStyleSilver,
}

var siteColors = []SiteColor{
	SiteColorViolet, SiteColorIndigo, SiteColorBlue, SiteColorSky, SiteColorTeal, SiteColorGreen, SiteColorOlive, SiteColorAmber, SiteColorOrange, SiteColorRed, SiteColorRose, SiteColorOrchid,
}

type Service struct {
	pool    *pgxpool.Pool
	now     func() time.Time
	patreon *patreon
	nudged  chan struct{}
}

func NewService(pool *pgxpool.Pool, settings PatreonSettings) *Service {
	return &Service{pool: pool, now: time.Now, patreon: newPatreon(settings), nudged: make(chan struct{}, 1)}
}

type monthIn struct {
	Month time.Time
	Cents float64
}

func (s *Service) Bill(ctx context.Context) (Bill, error) {
	rows, err := s.pool.Query(ctx, `
		select date_trunc('month', begins::timestamp), sum(came_in)::float8 from paid_months group by 1 order by 1
	`)
	if err != nil {
		return Bill{}, fmt.Errorf("read what came in: %w", err)
	}
	months, err := pgx.CollectRows(rows, pgx.RowToStructByPos[monthIn])
	if err != nil {
		return Bill{}, fmt.Errorf("read what came in: %w", err)
	}
	return billFor(months, s.now()), nil
}

func billFor(months []monthIn, now time.Time) Bill {
	now = now.UTC()
	this := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)
	cameIn := map[time.Time]float64{}
	for _, one := range months {
		cameIn[one.Month.UTC()] = one.Cents
	}
	left := 0.0
	if len(months) > 0 {
		for month := months[0].Month.UTC(); month.Before(this); month = month.AddDate(0, 1, 0) {
			left = leftAfter(left + cameIn[month])
		}
	}
	bill := Bill{
		Month: this.Format("2006-01"), Cents: monthlyBill,
		CameIn: int(math.Round(cameIn[this])), LeftOver: int(math.Round(left)),
	}
	left += cameIn[this]
	for left >= monthlyBill && bill.Ahead < mostAhead {
		left = leftAfter(left) + cameIn[this.AddDate(0, bill.Ahead+1, 0)]
		if left >= monthlyBill {
			bill.Ahead++
		}
	}
	return bill
}

func leftAfter(money float64) float64 {
	return min(max(money-monthlyBill, 0), mostAhead*monthlyBill)
}

func (s *Service) Supporters(ctx context.Context) (Supporters, error) {
	bill, err := s.Bill(ctx)
	if err != nil {
		return Supporters{}, err
	}
	found := Supporters{Bill: bill}
	rows, err := s.pool.Query(ctx, `
		select person.username, one.months, one.name_style
		  from supporters one join users person on person.id = one.user_id
		 where one.active and one.named
		 order by one.months desc, person.username
	`)
	if err != nil {
		return Supporters{}, fmt.Errorf("list supporters: %w", err)
	}
	if found.People, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Supporter]); err != nil {
		return Supporters{}, fmt.Errorf("list supporters: %w", err)
	}
	if err := s.pool.QueryRow(ctx, `select count(*) from supporters where active and not named`).Scan(&found.Unnamed); err != nil {
		return Supporters{}, fmt.Errorf("count unnamed supporters: %w", err)
	}
	return found, nil
}

func (s *Service) Own(ctx context.Context, account uuid.UUID) (OwnSupport, error) {
	var own OwnSupport
	err := s.pool.QueryRow(ctx, `
		select coalesce(one.active, false), coalesce(one.months, 0), person.name_style, person.named_as_supporter, person.site_color,
		       case when payer.id is null then 'none' when payer.standing = 'declined' then 'declined' when one.paid then 'paying' else 'stopped' end
		  from users person left join supporters one on one.user_id = person.id
		  left join patreon_accounts payer on payer.user_id = person.id and payer.disconnected_on is null
		 where person.id = $1
	`, account).Scan(&own.Active, &own.Months, &own.NameStyle, &own.Named, &own.SiteColor, &own.Patreon)
	if err != nil {
		return OwnSupport{}, fmt.Errorf("read someone's support: %w", err)
	}
	return own, nil
}

var (
	ErrNameStyle = errors.New("no such name style")
	ErrSiteColor = errors.New("no such site color")
)

func (s *Service) Save(ctx context.Context, account uuid.UUID, choice SaveSupportRequest) error {
	if !slices.Contains(nameStyles, choice.NameStyle) {
		return ErrNameStyle
	}
	if !slices.Contains(siteColors, choice.SiteColor) {
		return ErrSiteColor
	}
	if _, err := s.pool.Exec(ctx, `
		update users set name_style = $2, named_as_supporter = $3, site_color = $4 where id = $1
	`, account, choice.NameStyle, choice.Named, choice.SiteColor); err != nil {
		return fmt.Errorf("save a supporter's choices: %w", err)
	}
	return nil
}
