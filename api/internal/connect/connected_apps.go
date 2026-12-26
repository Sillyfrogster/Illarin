package connect

import (
	"context"
	"errors"
	"fmt"

	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

func (s *Apps) LiveByID(
	ctx context.Context,
	userID uuid.UUID,
	appID uuid.UUID,
) (ConnectedApp, error) {
	row, err := db.New(s.pool).LiveConnectedApp(ctx, db.LiveConnectedAppParams{
		ConnectedAppID: uuidValue(appID), UserID: uuidValue(userID),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return ConnectedApp{}, ErrAppNotFound
	}
	if err != nil {
		return ConnectedApp{}, fmt.Errorf("read a live connected app: %w", err)
	}
	return connectedAppFrom(row), nil
}

func connectedAppFrom(row db.LiveConnectedAppRow) ConnectedApp {
	return ConnectedApp{
		ID: uuid.UUID(row.ID.Bytes), UserID: uuid.UUID(row.UserID.Bytes),
		AppName: row.AppName, Name: row.Name,
		Capabilities: capabilitiesFrom(
			row.AppVersion, row.ProtocolVersion.Int32, row.Capabilities, row.AcceptedFormats,
		),
		Prefix: row.RefreshTokenPrefix, Permissions: permissionsFrom(row.Permissions),
		ConnectedAt: row.ConnectedAt.Time, LastSeenAt: optionalTime(row.LastSeenAt),
	}
}
