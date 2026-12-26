package work

import (
	"context"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// InsertWork makes a work and its empty draft
func InsertWork(ctx context.Context, tx pgx.Tx, a Work, ownerID uuid.UUID, madeAt *time.Time) (time.Time, error) {
	queries := db.New(tx)
	made, err := queries.InsertWork(ctx, db.InsertWorkParams{
		ID: uuidToPgtype(a.ID), Type: a.Type, OwnerID: uuidToPgtype(ownerID),
		Visibility: string(a.Visibility), Lifecycle: string(a.Lifecycle), CreatedAt: timeToNullable(madeAt),
	})
	if err != nil {
		return time.Time{}, fmt.Errorf("insert work: %w", err)
	}
	if err := queries.InsertDraft(ctx, db.InsertDraftParams{
		WorkID: uuidToPgtype(a.ID), Name: a.Name, Blurb: a.Blurb, Tags: a.Tags, IsNsfw: boolToNullable(a.IsNSFW),
		WorkVersion: a.WorkVersion, CreditedAuthor: a.CreditedAuthor, Nickname: a.Nickname,
		OriginalFormat: textToNullable(a.OriginalFormat),
	}); err != nil {
		return time.Time{}, fmt.Errorf("insert the draft: %w", err)
	}
	return timeFromPgtype(made), nil
}
