package failure

import (
	"context"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// what the site's own pages send in could come from anyone, so all of it shares one alert a day
func tellIfRepeating(ctx context.Context, tx pgx.Tx, one failure, id uuid.UUID) error {
	var many int
	if err := tx.QueryRow(ctx, `
		select count(*) from failure_codes code join failures one on one.id = code.failure_id
		 where code.at > now() - interval '1 hour'
		   and case when $2 then one.on_site else one.id = $1 end
	`, id, one.onSite).Scan(&many); err != nil {
		return fmt.Errorf("count how often it broke: %w", err)
	}
	if many < repeats {
		return nil
	}
	said := alert.Alert{
		Kind: alert.Trouble, Key: "failure " + id.String(), Title: "Keeps breaking: " + one.what,
		Line: fmt.Sprintf("%d times in the last hour, at %s.", many, one.place), Path: "/staff/errors?open=" + id.String(),
	}
	if one.onSite {
		said.Key, said.Title = siteAlert, "Pages keep failing to load"
		said.Line, said.Path = fmt.Sprintf("%d times in the last hour.", many), "/staff/errors"
	}
	return alert.Queue(ctx, tx, said)
}
