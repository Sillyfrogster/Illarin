package connect

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Works interface {
	SendableWork(ctx context.Context, q db.DBTX, workID, receiverID uuid.UUID) (Sendable, error)
	SignedURL(path string) string
	ValidSignature(path, expires, signature string) bool
}

type Settings struct {
	HoldFloor         time.Duration
	HoldCeiling       time.Duration
	Recheck           time.Duration
	Lease             time.Duration
	Retention         time.Duration
	CleanupInterval   time.Duration
	Batch             int
	MaxAttempts       int
	MaxUnopened       int
	RetryWait         time.Duration
	PendingPerApp     int
	ConcurrentHolds   int
	MaxAcknowledged   int
	MaxLibraryEntries int
}

func DefaultSettings() Settings {
	return Settings{
		HoldFloor:         25 * time.Second,
		HoldCeiling:       30 * time.Second,
		Recheck:           5 * time.Second,
		Lease:             15 * time.Minute,
		Retention:         30 * 24 * time.Hour,
		CleanupInterval:   5 * time.Minute,
		Batch:             10,
		MaxAttempts:       3,
		MaxUnopened:       5,
		RetryWait:         time.Minute,
		PendingPerApp:     300,
		ConcurrentHolds:   512,
		MaxAcknowledged:   32,
		MaxLibraryEntries: 2000,
	}
}

const (
	actionQueue     = "send-queue"
	actionCollect   = "send-collect"
	actionSyncPart  = "library-sync"
	actionSyncWhole = "library-snapshot"
	queueLimit      = 600
	collectLimit    = 400
	syncPartLimit   = 120
	syncWholeLimit  = 24
	sendPathStart   = "/send/"
)

type Sends struct {
	pool     *pgxpool.Pool
	works    Works
	apps     *Apps
	settings Settings
	waiting  *hub
	now      func() time.Time
	onFailed FailureListener
}

type FailedDelivery struct {
	UserID         uuid.UUID
	ConnectedAppID uuid.UUID
	AppName        string
	WorkID         uuid.UUID
	Reason         Reason
	AppSaid        string
}

type FailureListener func(ctx context.Context, tx pgx.Tx, failed FailedDelivery) error

func (s *Sends) OnFailed(listener FailureListener) { s.onFailed = listener }

func (s *Sends) tellFailed(ctx context.Context, tx pgx.Tx, failed FailedDelivery) error {
	if s.onFailed == nil {
		return nil
	}
	return s.onFailed(ctx, tx, failed)
}

func NewSends(
	pool *pgxpool.Pool,
	works Works,
	apps *Apps,
	settings Settings,
) *Sends {
	return &Sends{
		pool: pool, works: works, apps: apps, settings: settings,
		waiting: newHub(settings.ConcurrentHolds), now: time.Now,
	}
}

func (s *Sends) Queue(
	ctx context.Context,
	userID uuid.UUID,
	appID uuid.UUID,
	workID uuid.UUID,
) (Send, error) {
	if err := s.apps.limits.Take(
		ctx, actionQueue, userID.String(), queueLimit, time.Hour,
	); err != nil {
		return Send{}, err
	}
	app, err := s.apps.LiveByID(ctx, userID, appID)
	if errors.Is(err, ErrAppNotFound) {
		return Send{}, ErrNoAppOfYours
	}
	if err != nil {
		return Send{}, err
	}
	if !app.Grants(PermissionReceiveWorks) {
		return Send{}, ErrMissingPermission
	}
	sendable, err := s.works.SendableWork(ctx, s.pool, workID, userID)
	if errors.Is(err, ErrNotSendable) {
		return Send{}, ErrWorkNotSendable
	}
	if err != nil {
		return Send{}, err
	}
	if !installs(app.Declared, sendable) {
		return Send{}, ErrCannotInstall
	}
	if _, _, chosen := chooseFormat(
		app.AcceptedFormats, sendable.Formats, sendable.HasOriginal,
	); !chosen {
		return Send{}, ErrNoFormat
	}

	queries := db.New(s.pool)
	waiting, err := queries.CountLiveSends(ctx, uuidValue(appID))
	if err != nil {
		return Send{}, fmt.Errorf("count waiting sends: %w", err)
	}
	if waiting >= int64(s.settings.PendingPerApp) {
		return Send{}, ErrQueueFull
	}
	row, err := queries.QueueSend(ctx, db.QueueSendParams{
		ID: uuidValue(uuid.New()), ConnectedAppID: uuidValue(appID),
		WorkID:    uuidValue(workID),
		ExpiresAt: timestamptz(s.now().Add(s.settings.Retention)),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return s.liveSend(ctx, appID, workID)
	}
	if err != nil {
		return Send{}, fmt.Errorf("queue a send: %w", err)
	}
	s.waiting.signal(appID)
	return sendFrom(row), nil
}

func (s *Sends) liveSend(
	ctx context.Context,
	appID uuid.UUID,
	workID uuid.UUID,
) (Send, error) {
	row, err := db.New(s.pool).LiveSendForWork(ctx, db.LiveSendForWorkParams{
		ConnectedAppID: uuidValue(appID), WorkID: uuidValue(workID),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Send{}, ErrSendNotFound
	}
	if err != nil {
		return Send{}, fmt.Errorf("read the waiting send: %w", err)
	}
	return sendFrom(db.QueueSendRow(row)), nil
}

func (s *Sends) Discard(ctx context.Context, userID, sendID uuid.UUID) error {
	discarded, err := db.New(s.pool).DiscardSend(ctx, db.DiscardSendParams{
		SendID: uuidValue(sendID), UserID: uuidValue(userID),
	})
	if err != nil {
		return fmt.Errorf("discard a send: %w", err)
	}
	if discarded == 0 {
		return ErrSendNotFound
	}
	return nil
}

func (s *Sends) WorkApps(
	ctx context.Context,
	userID uuid.UUID,
	workID uuid.UUID,
) (WorkApps, error) {
	queries := db.New(s.pool)
	sendable, err := s.works.SendableWork(ctx, s.pool, workID, userID)
	if errors.Is(err, ErrNotSendable) {
		return WorkApps{}, ErrWorkNotFound
	}
	if err != nil {
		return WorkApps{}, fmt.Errorf("read the formats a send can use: %w", err)
	}
	rows, err := queries.WorkConnectedAppStates(ctx, db.WorkConnectedAppStatesParams{
		WorkID: uuidValue(workID), UserID: uuidValue(userID),
	})
	if err != nil {
		return WorkApps{}, fmt.Errorf("read connected app state for a work: %w", err)
	}
	found := WorkApps{VersionNumber: max(sendable.PublishedNumber, 1), Items: []AppState{}}
	for _, row := range rows {
		_, _, hasFormat := chooseFormat(
			row.AcceptedFormats, sendable.Formats, sendable.HasOriginal,
		)
		hasReceivePermission := holdsPermission(row.Permissions, PermissionReceiveWorks)
		canInstall := installs(row.Capabilities, sendable)
		state := AppState{
			ConnectedAppID:    uuid.UUID(row.ID.Bytes),
			AppName:           row.AppName,
			Name:              row.Name,
			LastSeenAt:        optionalTime(row.LastSeenAt),
			CanReceive:        hasReceivePermission && canInstall && hasFormat,
			ReceivePermission: hasReceivePermission,
			FormatSupported:   hasFormat,
			InstallSupported:  canInstall,
			ReportsLibrary:    holdsPermission(row.Permissions, PermissionSyncLibrary),
		}
		if row.SendID.Valid {
			waiting := sendFrom(db.QueueSendRow{
				ID: row.SendID, ConnectedAppID: row.ID, WorkID: uuidValue(workID), State: row.SendState,
				SettledReason: row.SettledReason, AppSaid: row.AppSaid, QueuedAt: row.QueuedAt,
				SettledAt: row.SettledAt, ExpiresAt: row.ExpiresAt, UpdatesInstall: row.UpdatesInstall,
			})
			state.Send = &waiting
		}
		if installed := int(row.InstalledVersion); installed >= 0 {
			state.InstalledVersion = &installed
			state.UpdateAvailable = installed < sendable.PublishedNumber
		}
		found.Items = append(found.Items, state)
	}
	return found, nil
}

// works the account can't send are missing from the map
func (s *Sends) AppsForWorks(ctx context.Context, userID uuid.UUID, works []uuid.UUID) (map[uuid.UUID][]AppState, error) {
	found := make(map[uuid.UUID][]AppState, len(works))
	var linked bool
	if err := s.pool.QueryRow(ctx, `
		select exists (select from connected_apps where user_id = $1 and revoked_at is null)
	`, userID).Scan(&linked); err != nil {
		return nil, fmt.Errorf("read whether an account has a linked app: %w", err)
	}
	if !linked {
		return found, nil
	}
	for _, id := range works {
		apps, err := s.WorkApps(ctx, userID, id)
		if errors.Is(err, ErrWorkNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		found[id] = apps.Items
	}
	return found, nil
}

// UpdatableApps names the account's connected apps that hold an older copy of a work and can receive it.
func (s *Sends) UpdatableApps(ctx context.Context, userID uuid.UUID, works []uuid.UUID) (map[uuid.UUID][]AppState, error) {
	behind, err := s.worksInstalledBehind(ctx, userID, works)
	if err != nil {
		return nil, err
	}
	found, err := s.AppsForWorks(ctx, userID, behind)
	if err != nil {
		return nil, err
	}
	for id, apps := range found {
		found[id] = slices.DeleteFunc(apps, func(state AppState) bool { return !state.UpdateAvailable || !state.CanReceive })
	}
	return found, nil
}

// worksInstalledBehind keeps only the works one of the account's connected apps holds an older copy of.
func (s *Sends) worksInstalledBehind(
	ctx context.Context,
	userID uuid.UUID,
	workIDs []uuid.UUID,
) ([]uuid.UUID, error) {
	if len(workIDs) == 0 {
		return nil, nil
	}
	rows, err := s.pool.Query(ctx, `
		select distinct subject.id
		  from connected_apps app cross join linked_works subject
		 where app.user_id = $1
		   and app.revoked_at is null
		   and subject.id = any($2::uuid[])
		   and app_has(app.id, subject.id) < subject.version_number
	`, userID, workIDs)
	if err != nil {
		return nil, fmt.Errorf("find the works a connected app holds an older copy of: %w", err)
	}
	defer rows.Close()
	behind := make([]uuid.UUID, 0, len(workIDs))
	for rows.Next() {
		var workID uuid.UUID
		if err := rows.Scan(&workID); err != nil {
			return nil, fmt.Errorf("read a work a connected app holds an older copy of: %w", err)
		}
		behind = append(behind, workID)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("find the works a connected app holds an older copy of: %w", err)
	}
	return behind, nil
}

func holdsPermission(permissions []string, wanted Permission) bool {
	return slices.Contains(permissions, string(wanted))
}

func sendFrom(row db.QueueSendRow) Send {
	return Send{
		ID: uuid.UUID(row.ID.Bytes), ConnectedAppID: uuid.UUID(row.ConnectedAppID.Bytes),
		WorkID: uuid.UUID(row.WorkID.Bytes), State: State(row.State),
		Reason: Reason(row.SettledReason.String), AppSaid: row.AppSaid.String, QueuedAt: row.QueuedAt.Time,
		SettledAt: optionalTime(row.SettledAt), ExpiresAt: row.ExpiresAt.Time,
		UpdatesInstall: row.UpdatesInstall,
	}
}
