package connect

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const holdMargin = 2 * time.Second

func (s *Sends) Collect(ctx context.Context, app ConnectedApp, report CollectReport) (Collected, error) {
	if len(report.Installed) > s.settings.MaxAcknowledged || len(report.Failed) > s.settings.MaxAcknowledged {
		return Collected{}, ErrAcknowledgement
	}
	if err := s.apps.limits.Take(
		ctx, actionCollect, app.ID.String(), collectLimit, time.Hour,
	); err != nil {
		return Collected{}, err
	}
	if err := s.settle(ctx, app, report); err != nil {
		return Collected{}, err
	}

	held, admitted := s.waiting.hold(app.ID)
	if !admitted {
		return Collected{}, ErrTooManyCollectors
	}
	defer s.waiting.release(app.ID, held)

	recheck := time.NewTicker(s.settings.Recheck)
	defer recheck.Stop()
	waitedOut := time.NewTimer(s.hold(ctx))
	defer waitedOut.Stop()
	for {
		collected, err := s.handOver(ctx, app)
		if err != nil {
			return Collected{}, err
		}
		if len(collected.Work) > 0 || len(collected.Takedowns) > 0 || collected.Trouble != nil {
			return collected, nil
		}
		select {
		case <-held.work:
		case <-recheck.C:
		case <-held.superseded:
			return Collected{}, nil
		case <-waitedOut.C:
			return Collected{}, nil
		case <-ctx.Done():
			return Collected{}, ctx.Err()
		}
	}
}

func (s *Sends) hold(ctx context.Context) time.Duration {
	spread := s.settings.HoldCeiling - s.settings.HoldFloor
	wait := s.settings.HoldFloor
	if spread > 0 {
		wait += rand.N(spread)
	}
	deadline, set := ctx.Deadline()
	if !set {
		return wait
	}
	allowed := time.Until(deadline) - holdMargin
	if allowed < wait {
		wait = allowed
	}
	if wait < 0 {
		wait = 0
	}
	return wait
}

// a work is claimed before it is prepared to keep a broken one moving
func (s *Sends) handOver(ctx context.Context, app ConnectedApp) (Collected, error) {
	queries := db.New(s.pool)
	waiting, err := queries.SomethingForApp(ctx, db.SomethingForAppParams{
		ConnectedAppID: uuidValue(app.ID), Types: format.InstalledTypes(),
	})
	if err != nil {
		return Collected{}, fmt.Errorf("look for waiting sends: %w", err)
	}
	if !waiting {
		return Collected{}, nil
	}
	var collected Collected
	for range s.settings.Batch {
		row, err := queries.ClaimSend(ctx, db.ClaimSendParams{
			LeaseExpiresAt: timestamptz(s.now().Add(s.settings.Lease)), ConnectedAppID: uuidValue(app.ID),
		})
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return Collected{}, fmt.Errorf("claim a send: %w", err)
		}
		tried := triedSend{id: row.ID, workID: row.WorkID, attempts: row.Attempts, unopened: row.Unopened}
		released, err := s.prepare(ctx, app, row, tried)
		if ctx.Err() != nil {
			return Collected{}, ctx.Err()
		}
		if err != nil {
			collected.Trouble = errors.Join(collected.Trouble, s.couldNotPrepare(ctx, app, tried, err))
			continue
		}
		if released != nil {
			collected.Work = append(collected.Work, *released)
		}
	}
	collected.Takedowns, err = takeTakedownNotices(ctx, queries, app.ID)
	return collected, err
}

func (s *Sends) prepare(
	ctx context.Context, app ConnectedApp, row db.ClaimSendRow, tried triedSend,
) (*Work, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin preparing a send: %w", err)
	}
	defer tx.Rollback(ctx)
	sendID := uuid.UUID(row.ID.Bytes)
	workID := uuid.UUID(row.WorkID.Bytes)
	sendable, err := s.works.SendableWork(ctx, tx, workID, app.UserID)
	if errors.Is(err, ErrNotSendable) || errors.Is(err, pgx.ErrNoRows) {
		if err := s.giveUp(ctx, tx, app, tried, ReasonWithdrawn, ""); err != nil {
			return nil, err
		}
		return nil, tx.Commit(ctx)
	}
	if err != nil {
		return nil, err
	}
	chosenFormat, label, chosen := chooseFormat(
		app.AcceptedFormats, sendable.Formats, sendable.HasOriginal,
	)
	if !chosen || !installs(app.Declared, sendable) {
		if err := s.giveUp(ctx, tx, app, tried, ReasonUnsupported, ""); err != nil {
			return nil, err
		}
		return nil, tx.Commit(ctx)
	}
	if err := db.New(tx).NameSend(ctx, db.NameSendParams{
		ChosenFormat: chosenFormat, VersionNumber: int32(sendable.PublishedNumber), ID: row.ID,
	}); err != nil {
		return nil, fmt.Errorf("record what a send holds: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit a prepared send: %w", err)
	}
	return &Work{
		ID: sendID, WorkID: workID,
		VersionNumber: max(sendable.PublishedNumber, 1),
		Type:          sendable.Type, Name: sendable.Name,
		Format: chosenFormat, Label: label,
		QueuedAt: row.QueuedAt.Time, LeaseExpiresAt: row.LeaseExpiresAt.Time,
		Files: s.files(sendID, sendable),
	}, nil
}

func (s *Sends) files(sendID uuid.UUID, sendable Sendable) []File {
	files := make([]File, 0, len(sendable.Pictures)+1)
	files = append(files, File{
		Type: FileExport,
		URL:  s.works.SignedURL(sendPathStart + sendID.String() + "/export"),
	})
	for _, picture := range sendable.Pictures {
		mediaID := picture.MediaID
		files = append(files, File{
			Type: FilePicture, URL: picture.URL, MediaID: &mediaID,
			Role: picture.Role, IsCover: picture.IsCover,
		})
	}
	return files
}

func uuidValues(values []uuid.UUID) []pgtype.UUID {
	converted := make([]pgtype.UUID, len(values))
	for index, value := range values {
		converted[index] = uuidValue(value)
	}
	return converted
}

func textValue(value string) pgtype.Text {
	return pgtype.Text{String: value, Valid: value != ""}
}
