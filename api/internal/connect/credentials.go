package connect

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/credential"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

type tokenPair struct {
	access  credential.Secret
	refresh credential.Secret
}

func mintTokenPair() (tokenPair, error) {
	access, err := credential.Mint(credential.AppAccess)
	if err != nil {
		return tokenPair{}, err
	}
	refresh, err := credential.Mint(credential.AppRefresh)
	if err != nil {
		return tokenPair{}, err
	}
	return tokenPair{access: access, refresh: refresh}, nil
}

func (p tokenPair) store(ctx context.Context, queries *db.Queries, appID pgtype.UUID) error {
	if err := queries.InsertAppTokenPair(ctx, db.InsertAppTokenPairParams{
		ConnectedAppID: appID, AccessTokenHash: p.access.Hash, RefreshTokenHash: p.refresh.Hash,
	}); err != nil {
		return fmt.Errorf("store an app's tokens: %w", err)
	}
	return nil
}

func (p tokenPair) credentials(app ConnectedApp) Credentials {
	app.Prefix = p.refresh.Prefix
	return Credentials{
		ConnectedApp: app,
		AccessToken:  p.access.Value, AccessTokenExpiresAt: accessTokenEnd,
		RefreshToken: p.refresh.Value,
	}
}

// the old pair works until the new one is used
func (s *Apps) Refresh(ctx context.Context, source, refreshToken string) (Credentials, error) {
	if err := s.limits.Take(ctx, "refresh", source, 600, time.Hour); err != nil {
		return Credentials{}, err
	}
	token, ok := credential.Read(refreshToken, credential.AppRefresh)
	if !ok {
		return Credentials{}, ErrNotLive
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Credentials{}, fmt.Errorf("begin token refresh: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	row, err := queries.UseAppToken(ctx, token.Hash)
	if errors.Is(err, pgx.ErrNoRows) {
		if err := refuseSuspended(ctx, queries, token.Hash); err != nil {
			return Credentials{}, err
		}
		return Credentials{}, unlinkReusedToken(ctx, tx, queries, token.Hash)
	}
	if err != nil {
		return Credentials{}, fmt.Errorf("read refresh token: %w", err)
	}
	pair, err := mintTokenPair()
	if err != nil {
		return Credentials{}, err
	}
	if err := pair.store(ctx, queries, row.ID); err != nil {
		return Credentials{}, err
	}
	if err := queries.SetAppTokenPrefix(ctx, db.SetAppTokenPrefixParams{
		RefreshTokenPrefix: pair.refresh.Prefix, ConnectedAppID: row.ID,
	}); err != nil {
		return Credentials{}, fmt.Errorf("name the new refresh token: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Credentials{}, fmt.Errorf("commit token refresh: %w", err)
	}
	return pair.credentials(connectedAppFrom(db.LiveConnectedAppRow(row))), nil
}

// a suspended account's link must not look ended
func refuseSuspended(ctx context.Context, queries *db.Queries, hash []byte) error {
	suspended, err := queries.TokenOfSuspendedAccount(ctx, hash)
	if err != nil {
		return fmt.Errorf("check for a suspended account: %w", err)
	}
	if suspended {
		return ErrAccountSuspended
	}
	return nil
}

func unlinkReusedToken(ctx context.Context, tx pgx.Tx, queries *db.Queries, hash []byte) error {
	appID, err := queries.ConnectedAppForRetiredRefreshToken(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotLive
	}
	if err != nil {
		return fmt.Errorf("check refresh reuse: %w", err)
	}
	if _, err := queries.RevokeConnectedApps(ctx, []pgtype.UUID{appID}); err != nil {
		return fmt.Errorf("revoke reused refresh token: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit refresh reuse revocation: %w", err)
	}
	return ErrRefreshReuse
}

func (s *Apps) Authenticate(ctx context.Context, token string, needs Permission) (ConnectedApp, error) {
	read, ok := credential.Read(token, credential.AppAccess)
	if !ok {
		return ConnectedApp{}, ErrNotLive
	}
	queries := db.New(s.pool)
	row, err := queries.UseAppToken(ctx, read.Hash)
	if errors.Is(err, pgx.ErrNoRows) {
		if err := refuseSuspended(ctx, queries, read.Hash); err != nil {
			return ConnectedApp{}, err
		}
		return ConnectedApp{}, ErrNotLive
	}
	if err != nil {
		return ConnectedApp{}, fmt.Errorf("read access token: %w", err)
	}
	app := connectedAppFrom(db.LiveConnectedAppRow(row))
	if needs != "" && !app.Grants(needs) {
		return ConnectedApp{}, ErrMissingPermission
	}
	return app, nil
}

func issueCredentials(
	ctx context.Context,
	queries *db.Queries,
	userID pgtype.UUID,
	start StartInput,
	replaces pgtype.UUID,
) (Credentials, error) {
	pair, err := mintTokenPair()
	if err != nil {
		return Credentials{}, err
	}
	appID := uuid.New()
	row, err := queries.InsertConnectedApp(ctx, db.InsertConnectedAppParams{
		ID: uuidValue(appID), UserID: userID,
		AppName:            start.AppName,
		Name:               start.Name,
		AppVersion:         optionalText(start.AppVersion),
		ProtocolVersion:    pgtype.Int4{Int32: int32(start.ProtocolVersion), Valid: true},
		Capabilities:       start.Declared,
		AcceptedFormats:    start.AcceptedFormats,
		RefreshTokenPrefix: pair.refresh.Prefix,
		Permissions:        permissionStrings(start.Permissions),
	})
	if err != nil {
		return Credentials{}, fmt.Errorf("create a connected app: %w", err)
	}
	if replaces.Valid {
		if err := replaceApp(ctx, queries, userID, replaces, uuidValue(appID)); err != nil {
			return Credentials{}, err
		}
	}
	if err := pair.store(ctx, queries, row.ID); err != nil {
		return Credentials{}, err
	}
	return pair.credentials(ConnectedApp{
		ID: appID, UserID: uuid.UUID(userID.Bytes),
		AppName: start.AppName, Name: start.Name, Capabilities: start.Capabilities,
		Permissions: permissionsFrom(row.Permissions), ConnectedAt: row.ConnectedAt.Time,
	}), nil
}

func replaceApp(ctx context.Context, queries *db.Queries, userID, oldID, newID pgtype.UUID) error {
	_, err := queries.LiveConnectedApp(ctx, db.LiveConnectedAppParams{
		ConnectedAppID: oldID, UserID: userID,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read the link being replaced: %w", err)
	}
	if err := queries.MoveSendsToApp(ctx, db.MoveSendsToAppParams{
		NewAppID: newID, OldAppID: oldID,
	}); err != nil {
		return fmt.Errorf("move waiting works to the new link: %w", err)
	}
	if err := queries.MoveLibraryToApp(ctx, db.MoveLibraryToAppParams{
		NewAppID: newID, OldAppID: oldID,
	}); err != nil {
		return fmt.Errorf("move the library to the new link: %w", err)
	}
	if _, err := queries.RevokeConnectedApps(ctx, []pgtype.UUID{oldID}); err != nil {
		return fmt.Errorf("end the replaced link: %w", err)
	}
	return nil
}
