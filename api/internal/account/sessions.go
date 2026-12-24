package account

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// Entry is a started session, or a wait for the second step when SecondStep is set
type Entry struct {
	Account    api.Account
	Token      string
	Expires    time.Time
	SecondStep bool
}

func insertSession(ctx context.Context, queries *db.Queries, userID pgtype.UUID, device string) (string, time.Time, error) {
	token, hash, err := newCredential()
	if err != nil {
		return "", time.Time{}, err
	}
	expires := time.Now().Add(sessionLifetime)
	if err := queries.DeleteExpiredSessions(ctx); err != nil {
		return "", time.Time{}, fmt.Errorf("clear expired sessions: %w", err)
	}
	if err := queries.InsertSession(ctx, db.InsertSessionParams{
		TokenHash: hash,
		UserID:    userID,
		ExpiresAt: timestamptz(expires),
		Device:    device,
	}); err != nil {
		return "", time.Time{}, fmt.Errorf("store session: %w", err)
	}
	return token, expires, nil
}

// RenewSession moves the end of a session in use, at most once an hour in the database
func (s *Service) RenewSession(ctx context.Context, token, device string) (time.Time, error) {
	expires := time.Now().Add(sessionLifetime)
	hash, ok := credentialHash(token)
	if !ok {
		return time.Time{}, ErrUnauthorized
	}
	if err := db.New(s.pool).RenewSession(ctx, db.RenewSessionParams{
		TokenHash: hash, ExpiresAt: timestamptz(expires), Device: device,
	}); err != nil {
		return time.Time{}, fmt.Errorf("renew session: %w", err)
	}
	return expires, nil
}

func (s *Service) Security(ctx context.Context, userID uuid.UUID, token string) (AccountSecurity, error) {
	queries := db.New(s.pool)
	id := uuidValue(userID)
	owner, err := queries.TwoStepForUser(ctx, id)
	if err != nil {
		return AccountSecurity{}, fmt.Errorf("read two-step sign-in: %w", err)
	}
	pending, err := queries.PendingEmailForUser(ctx, id)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return AccountSecurity{}, fmt.Errorf("read pending email: %w", err)
	}
	rows, err := queries.SessionsForUser(ctx, id)
	if err != nil {
		return AccountSecurity{}, fmt.Errorf("list sessions: %w", err)
	}
	here, _ := credentialHash(token)
	security := AccountSecurity{
		PendingEmail: pending, TwoStep: owner.TwoStepSince.Valid, CodesLeft: owner.CodesLeft,
		Devices: make([]SignedInDevice, 0, len(rows)),
	}
	for _, row := range rows {
		security.Devices = append(security.Devices, SignedInDevice{
			Id: uuid.UUID(row.ID.Bytes), Name: row.Device, Here: bytes.Equal(row.TokenHash, here),
			SignedInAt: row.CreatedAt.Time, LastUsedAt: row.LastUsedAt.Time,
		})
	}
	return security, nil
}

func (s *Service) SignOutDevice(ctx context.Context, userID, device uuid.UUID) error {
	removed, err := db.New(s.pool).DeleteSessionForUser(ctx, db.DeleteSessionForUserParams{
		ID: uuidValue(device), UserID: uuidValue(userID),
	})
	if err != nil {
		return fmt.Errorf("sign out device: %w", err)
	}
	if removed == 0 {
		return ErrDeviceNotFound
	}
	return nil
}

func (s *Service) SignOutOthers(ctx context.Context, userID uuid.UUID, token string) error {
	hash, ok := credentialHash(token)
	if !ok {
		return ErrUnauthorized
	}
	if err := db.New(s.pool).DeleteOtherSessionsForUser(ctx, db.DeleteOtherSessionsForUserParams{
		UserID: uuidValue(userID), TokenHash: hash,
	}); err != nil {
		return fmt.Errorf("sign out other devices: %w", err)
	}
	return nil
}

var ErrDeviceNotFound = errors.New("device is not signed in to this account")

// browsers that also claim to be Chrome or Safari are checked before those two
func deviceName(agent string) string {
	named := func(pairs [][2]string) string {
		for _, pair := range pairs {
			if strings.Contains(agent, pair[0]) {
				return pair[1]
			}
		}
		return ""
	}
	browser := named([][2]string{
		{"Edg", "Edge"}, {"OPR/", "Opera"}, {"SamsungBrowser", "Samsung Internet"}, {"Firefox", "Firefox"},
		{"FxiOS", "Firefox"}, {"CriOS", "Chrome"}, {"Chrome", "Chrome"}, {"Safari", "Safari"},
	})
	system := named([][2]string{
		{"iPhone", "iPhone"}, {"iPad", "iPad"}, {"Android", "Android"}, {"Windows", "Windows"},
		{"Mac OS X", "Mac"}, {"CrOS", "ChromeOS"}, {"Linux", "Linux"},
	})
	switch {
	case browser != "" && system != "":
		return browser + " on " + system
	case browser != "":
		return browser
	default:
		return system
	}
}
