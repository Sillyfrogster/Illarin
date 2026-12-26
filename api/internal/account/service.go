package account

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/mail"
	"net/url"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/secrets"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	verificationLifetime  = 24 * time.Hour
	passwordResetLifetime = time.Hour
	sessionLifetime       = 60 * 24 * time.Hour
	oauthStateLifetime    = 10 * time.Minute
)

var (
	ErrHandleUnavailable    = errors.New("handle is unavailable")
	ErrBarred               = errors.New("staff closed the account this address or Discord belonged to")
	ErrEmailUnavailable     = errors.New("verified email is already claimed")
	ErrVerification         = errors.New("verification link is invalid")
	ErrCredentials          = errors.New("credentials do not identify an account")
	ErrUnauthorized         = errors.New("no account is signed in")
	ErrEmailUnverified      = errors.New("email is not verified")
	ErrProfileNotFound      = errors.New("profile does not exist")
	ErrProfileRestricted    = errors.New("profile is restricted")
	ErrEmailUnchanged       = errors.New("email is already verified on this account")
	ErrEmailBelongsDiscord  = errors.New("verified email belongs to a Discord account")
	ErrDiscordUnavailable   = errors.New("Discord sign-in is not configured")
	ErrDiscordFlow          = errors.New("Discord sign-in could not be completed")
	ErrDiscordEmailConflict = errors.New("Discord email is already claimed")
	ErrDiscordClaimed       = errors.New("Discord identity is already claimed")
	ErrDiscordNotLinked     = errors.New("account has no Discord identity")
	ErrLastSignInMethod     = errors.New("account would have no verified sign-in method")
	ErrCurrentPassword      = errors.New("current password is not correct")
	ErrPasswordReset        = errors.New("password reset link is invalid")
)

type FieldError struct {
	Field   string
	Message string
}

func (e FieldError) Error() string { return e.Message }

type EmailSender interface {
	SendVerification(ctx context.Context, address, link string) error
	SendPasswordReset(ctx context.Context, address, link string) error
	SendNotice(ctx context.Context, address string, notice Notice) error
}

type DiscordProvider interface {
	AuthorizationURL(state string) string
	ExchangeProfile(ctx context.Context, code string) (DiscordProfile, error)
}

type Service struct {
	pool         *pgxpool.Pool
	sender       EmailSender
	discord      DiscordProvider
	media        *mediaproc.Library
	sealing      secrets.Key
	siteURL      string
	passwordCost passwordCost
	recommended  RecommendationListener
}

// an error from the listener undoes the recommendation
type RecommendationListener func(ctx context.Context, tx pgx.Tx, by, owner, work uuid.UUID) error

func (s *Service) OnRecommended(listener RecommendationListener) { s.recommended = listener }

func NewService(
	pool *pgxpool.Pool,
	sender EmailSender,
	discord DiscordProvider,
	library *mediaproc.Library,
	sealing secrets.Key,
	siteURL string,
) *Service {
	return &Service{
		pool:         pool,
		sender:       sender,
		discord:      discord,
		media:        library,
		sealing:      sealing,
		siteURL:      strings.TrimRight(siteURL, "/"),
		passwordCost: standardPasswordCost,
	}
}

// WithQuickPasswords returns a copy whose password hashes are cheap enough for tests
func (s *Service) WithQuickPasswords() *Service {
	copied := *s
	copied.passwordCost = passwordCost{memory: 64, passes: 1}
	return &copied
}

func (s *Service) SignUp(ctx context.Context, in SignUpInput) (api.Account, string, time.Time, error) {
	email, err := normalizeEmail(in.Email)
	if err != nil {
		return api.Account{}, "", time.Time{}, err
	}
	if err := validateHandle(in.Handle); err != nil {
		return api.Account{}, "", time.Time{}, err
	}
	if err := validatePassword(in.Password); err != nil {
		return api.Account{}, "", time.Time{}, err
	}
	if in.App != "" && !ValidApp(in.App) {
		return api.Account{}, "", time.Time{}, FieldError{Field: "app", Message: "Choose one of the apps listed, or any."}
	}
	if in.NSFW != "" && !in.NSFW.valid() {
		return api.Account{}, "", time.Time{}, FieldError{Field: "nsfwPreference", Message: "Choose hidden, blurred or shown."}
	}

	passwordHash, err := hashPassword(in.Password, s.passwordCost)
	if err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("hash password: %w", err)
	}
	verificationToken, verificationHash, err := newCredential()
	if err != nil {
		return api.Account{}, "", time.Time{}, err
	}

	now := time.Now()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("begin sign up: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)

	if _, err := queries.LockHandle(ctx, in.Handle); err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("lock handle: %w", err)
	}
	unavailable, err := queries.HandleUnavailable(ctx, in.Handle)
	if err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("check handle: %w", err)
	}
	if unavailable {
		return api.Account{}, "", time.Time{}, ErrHandleUnavailable
	}
	if _, err := queries.LockEmail(ctx, email); err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("lock email: %w", err)
	}
	claimed, err := queries.VerifiedEmailExists(ctx, text(email))
	if err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("check email: %w", err)
	}
	if claimed {
		discordLinked, err := queries.VerifiedEmailBelongsToDiscordAccount(ctx, text(email))
		if err != nil {
			return api.Account{}, "", time.Time{}, fmt.Errorf("check email sign-in methods: %w", err)
		}
		if discordLinked {
			return api.Account{}, "", time.Time{}, ErrEmailBelongsDiscord
		}
		return api.Account{}, "", time.Time{}, ErrEmailUnavailable
	}
	if err := checkBarred(ctx, tx, emailHash(email)); err != nil {
		return api.Account{}, "", time.Time{}, err
	}

	userID := uuid.New()
	row, err := queries.InsertUser(ctx, db.InsertUserParams{
		ID:           uuidValue(userID),
		Username:     in.Handle,
		Email:        text(email),
		PasswordHash: text(passwordHash),
	})
	if err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("create account: %w", err)
	}
	if err := queries.SetNewAccountPreferences(ctx, newAccountPreferences(row.ID, in.App, in.NSFW)); err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("save preferences: %w", err)
	}
	if in.Adult {
		if err := queries.SetAdult(ctx, row.ID); err != nil {
			return api.Account{}, "", time.Time{}, fmt.Errorf("save the age answer: %w", err)
		}
	}
	if err := queries.InsertEmailVerificationToken(ctx, db.InsertEmailVerificationTokenParams{
		TokenHash: verificationHash,
		UserID:    uuidValue(userID),
		Email:     email,
		ExpiresAt: timestamptz(now.Add(verificationLifetime)),
	}); err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("store verification: %w", err)
	}
	sessionToken, sessionExpires, err := insertSession(ctx, queries, uuidValue(userID), in.Device)
	if err != nil {
		return api.Account{}, "", time.Time{}, err
	}

	link := s.siteURL + "/verify-email?token=" + url.QueryEscape(verificationToken)
	if err := s.sender.SendVerification(ctx, email, link); err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("send verification: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return api.Account{}, "", time.Time{}, fmt.Errorf("commit sign up: %w", err)
	}

	return accountFrom(accountRecord{
			ID: row.ID, Handle: row.Username, Email: row.Email, Verified: row.EmailVerifiedAt,
			HasPassword: true, DiscordLinked: false,
		}),
		sessionToken, sessionExpires, nil
}

func (s *Service) Current(ctx context.Context, token string) (*api.Account, error) {
	hash, ok := credentialHash(token)
	if !ok {
		return nil, nil
	}
	row, err := db.New(s.pool).UserBySessionHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read session: %w", err)
	}
	account := accountFrom(accountRecord{
		ID: row.ID, Handle: row.Username, Email: row.Email, Verified: row.EmailVerifiedAt,
		HasPassword: row.HasPassword, DiscordLinked: row.DiscordLinked, Role: api.Role(row.Role),
	})
	account.TwoStep, account.Adult = row.TwoStep, row.Adult
	if row.ClosingSince.Valid {
		closes := row.ClosingSince.Time.Add(closingPeriod)
		account.ClosesAt = &closes
	}
	if row.LockReason.Valid {
		account.Lock = &api.Lock{Closed: row.LockClosed.Bool, Reason: row.LockReason.String, MayCopy: row.LockMayCopy.Bool}
		if row.LockUntil.Valid {
			account.Lock.Until = &row.LockUntil.Time
		}
	}
	return &account, nil
}

func (s *Service) NSFWPreference(ctx context.Context, token string) (NSFWPreference, error) {
	hash, ok := credentialHash(token)
	if !ok {
		return NSFWBlurred, nil
	}
	preference, err := db.New(s.pool).NSFWPreferenceBySessionHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return NSFWBlurred, nil
	}
	if err != nil {
		return "", fmt.Errorf("read content preference: %w", err)
	}
	return NSFWPreference(preference), nil
}

func (s *Service) SetNSFWPreference(
	ctx context.Context,
	token string,
	preference NSFWPreference,
) error {
	if !preference.valid() {
		return FieldError{Field: "visibility", Message: "Choose hidden, blurred or shown."}
	}
	hash, ok := credentialHash(token)
	if !ok {
		return ErrUnauthorized
	}
	changed, err := db.New(s.pool).SetNSFWPreferenceBySessionHash(
		ctx,
		db.SetNSFWPreferenceBySessionHashParams{
			NsfwPreference: string(preference),
			TokenHash:      hash,
		},
	)
	if err != nil {
		return fmt.Errorf("save content preference: %w", err)
	}
	if changed == 0 {
		return ErrUnauthorized
	}
	return nil
}

// Preferences reads the signed-in reader's choices, or the defaults for a reader signed out
func (s *Service) Preferences(ctx context.Context, token string) (Preferences, error) {
	signedOut := Preferences{NSFW: NSFWBlurred}
	hash, ok := credentialHash(token)
	if !ok {
		return signedOut, nil
	}
	row, err := db.New(s.pool).PreferencesBySessionHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return signedOut, nil
	}
	if err != nil {
		return Preferences{}, fmt.Errorf("read preferences: %w", err)
	}
	preferences := Preferences{NSFW: NSFWPreference(row.NsfwPreference)}
	if row.AppPreference.Valid && ValidApp(row.AppPreference.String) {
		preferences.App = &row.AppPreference.String
	}
	return preferences, nil
}

func (s *Service) SetAppPreference(ctx context.Context, token string, app string) error {
	if !ValidApp(app) {
		return FieldError{Field: "app", Message: "Choose one of the apps listed, or any."}
	}
	hash, ok := credentialHash(token)
	if !ok {
		return ErrUnauthorized
	}
	changed, err := db.New(s.pool).SetAppPreferenceBySessionHash(ctx, db.SetAppPreferenceBySessionHashParams{
		AppPreference: text(app),
		TokenHash:     hash,
	})
	if err != nil {
		return fmt.Errorf("save app preference: %w", err)
	}
	if changed == 0 {
		return ErrUnauthorized
	}
	return nil
}

func newAccountPreferences(id pgtype.UUID, app string, nsfw NSFWPreference) db.SetNewAccountPreferencesParams {
	return db.SetNewAccountPreferencesParams{
		ID:             id,
		AppPreference:  pgtype.Text{String: app, Valid: app != ""},
		NsfwPreference: pgtype.Text{String: string(nsfw), Valid: nsfw != ""},
	}
}

func (s *Service) VerifyEmail(ctx context.Context, token string) (api.Account, error) {
	hash, ok := credentialHash(token)
	if !ok {
		return api.Account{}, ErrVerification
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return api.Account{}, fmt.Errorf("begin verification: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)

	email, err := queries.VerificationEmailByHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return api.Account{}, ErrVerification
	}
	if err != nil {
		return api.Account{}, fmt.Errorf("read verification: %w", err)
	}
	if _, err := queries.LockEmail(ctx, email); err != nil {
		return api.Account{}, fmt.Errorf("lock email: %w", err)
	}
	verification, err := queries.VerificationByHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return api.Account{}, ErrVerification
	}
	if err != nil {
		return api.Account{}, fmt.Errorf("recheck verification: %w", err)
	}
	if verification.Email != email {
		return api.Account{}, ErrVerification
	}
	previous, err := queries.TwoStepForUser(ctx, verification.UserID)
	if err != nil {
		return api.Account{}, fmt.Errorf("read email before verification: %w", err)
	}
	verified, err := queries.VerifyUserEmail(ctx, db.VerifyUserEmailParams{
		ID:    verification.UserID,
		Email: text(verification.Email),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return api.Account{}, ErrVerification
	}
	var databaseError *pgconn.PgError
	if errors.As(err, &databaseError) && databaseError.Code == "23505" {
		return api.Account{}, ErrEmailUnavailable
	}
	if err != nil {
		return api.Account{}, fmt.Errorf("verify email: %w", err)
	}
	if err := queries.ClearPendingEmailCopies(ctx, db.ClearPendingEmailCopiesParams{
		Email: text(verification.Email),
		ID:    verification.UserID,
	}); err != nil {
		return api.Account{}, fmt.Errorf("clear pending emails: %w", err)
	}
	if err := queries.DeleteVerificationTokensForEmail(ctx, verification.Email); err != nil {
		return api.Account{}, fmt.Errorf("clear verification links: %w", err)
	}
	if err := queries.DeletePasswordResetForUser(ctx, verification.UserID); err != nil {
		return api.Account{}, fmt.Errorf("clear password resets: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return api.Account{}, fmt.Errorf("commit verification: %w", err)
	}
	if previous.EmailVerifiedAt.Valid && previous.Email.String != email {
		s.notify(ctx, previous.Email.String, noticeEmailChanged)
	}

	return accountFrom(accountRecord{
		ID: verified.ID, Handle: verified.Username, Email: verified.Email,
		Verified: verified.EmailVerifiedAt, HasPassword: verified.HasPassword,
		DiscordLinked: verified.DiscordLinked,
	}), nil
}

func (s *Service) SignIn(ctx context.Context, email, password, known, device string) (Entry, error) {
	normalized, err := normalizeEmail(email)
	if err != nil {
		return Entry{}, ErrCredentials
	}
	key := s.passwordKey(normalized, known)
	if err := s.checkWait(ctx, key); err != nil {
		return Entry{}, err
	}
	queries := db.New(s.pool)
	rows, err := queries.UsersForSignIn(ctx, text(normalized))
	if err != nil {
		return Entry{}, fmt.Errorf("find account: %w", err)
	}

	var matches []db.UsersForSignInRow
	stale := false
	if len(rows) == 0 {
		argonKey(password, make([]byte, argonSaltBytes), s.passwordCost)
	}
	for _, row := range rows {
		matched, old := checkPassword(row.PasswordHash.String, password, s.passwordCost)
		if matched {
			matches, stale = append(matches, row), old
		}
	}
	if len(matches) != 1 {
		return Entry{}, s.countFailure(ctx, key, ErrCredentials)
	}
	if err := s.clearFailures(ctx, key); err != nil {
		return Entry{}, err
	}
	row := matches[0]
	if stale {
		if err := s.replacePassword(ctx, queries, row.ID, password); err != nil {
			return Entry{}, err
		}
	}
	return s.admit(ctx, queries, accountFrom(accountRecord{
		ID: row.ID, Handle: row.Username, Email: row.Email, Verified: row.EmailVerifiedAt,
		HasPassword: true, DiscordLinked: row.DiscordLinked, Role: api.Role(row.Role),
	}), device)
}

func (s *Service) replacePassword(ctx context.Context, queries *db.Queries, id pgtype.UUID, password string) error {
	hash, err := hashPassword(password, s.passwordCost)
	if err != nil {
		return err
	}
	if err := queries.ReplacePassword(ctx, db.ReplacePasswordParams{ID: id, PasswordHash: text(hash)}); err != nil {
		return fmt.Errorf("save password: %w", err)
	}
	return nil
}

// confirmPassword passes an account that has no password, since it signs in with Discord
func (s *Service) confirmPassword(ctx context.Context, id uuid.UUID, password string) error {
	key := failureKey("confirm", id.String())
	if err := s.checkWait(ctx, key); err != nil {
		return err
	}
	stored, err := db.New(s.pool).PasswordHashForUser(ctx, uuidValue(id))
	if err != nil {
		return fmt.Errorf("read password: %w", err)
	}
	if !stored.Valid {
		return nil
	}
	if matched, _ := checkPassword(stored.String, password, s.passwordCost); !matched {
		return s.countFailure(ctx, key, ErrCurrentPassword)
	}
	return s.clearFailures(ctx, key)
}

func (s *Service) SignOut(ctx context.Context, token string) error {
	hash, ok := credentialHash(token)
	if !ok {
		return nil
	}
	if err := db.New(s.pool).DeleteSession(ctx, hash); err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

func (s *Service) RenameHandle(ctx context.Context, token, handle string) (api.Account, error) {
	if err := validateHandle(handle); err != nil {
		return api.Account{}, err
	}
	hash, ok := credentialHash(token)
	if !ok {
		return api.Account{}, ErrUnauthorized
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return api.Account{}, fmt.Errorf("begin handle rename: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)

	current, err := queries.UserBySessionHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return api.Account{}, ErrUnauthorized
	}
	if err != nil {
		return api.Account{}, fmt.Errorf("read account: %w", err)
	}
	if !current.EmailVerifiedAt.Valid {
		return api.Account{}, ErrEmailUnverified
	}
	oldHandle, err := queries.UserHandleForUpdate(ctx, current.ID)
	if err != nil {
		return api.Account{}, fmt.Errorf("lock account: %w", err)
	}
	if oldHandle == handle {
		unchanged := accountFrom(accountRecord{
			ID: current.ID, Handle: oldHandle, Email: current.Email,
			Verified: current.EmailVerifiedAt, HasPassword: current.HasPassword,
			DiscordLinked: current.DiscordLinked, Role: api.Role(current.Role),
		})
		if err := tx.Commit(ctx); err != nil {
			return api.Account{}, fmt.Errorf("commit unchanged handle: %w", err)
		}
		return unchanged, nil
	}
	for _, value := range orderedHandles(oldHandle, handle) {
		if _, err := queries.LockHandle(ctx, value); err != nil {
			return api.Account{}, fmt.Errorf("lock handle: %w", err)
		}
	}
	unavailable, err := queries.HandleUnavailable(ctx, handle)
	if err != nil {
		return api.Account{}, fmt.Errorf("check handle: %w", err)
	}
	if unavailable {
		return api.Account{}, ErrHandleUnavailable
	}
	if err := queries.InsertRetiredHandle(ctx, oldHandle); err != nil {
		return api.Account{}, fmt.Errorf("retire handle: %w", err)
	}
	updated, err := queries.UpdateUserHandle(ctx, db.UpdateUserHandleParams{
		ID:       current.ID,
		Username: handle,
	})
	if err != nil {
		return api.Account{}, fmt.Errorf("rename handle: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return api.Account{}, fmt.Errorf("commit handle rename: %w", err)
	}
	return accountFrom(accountRecord{
		ID: updated.ID, Handle: updated.Username, Email: updated.Email,
		Verified: updated.EmailVerifiedAt, HasPassword: current.HasPassword,
		DiscordLinked: current.DiscordLinked, Role: api.Role(current.Role),
	}), nil
}

func (s *Service) CreatorListing(ctx context.Context, handle string) (CreatorListing, error) {
	row, err := db.New(s.pool).ProfileByHandle(ctx, handle)
	if errors.Is(err, pgx.ErrNoRows) {
		return CreatorListing{}, ErrProfileNotFound
	}
	if err != nil {
		return CreatorListing{}, fmt.Errorf("read creator listing: %w", err)
	}
	return CreatorListing{
		ID: uuid.UUID(row.ID.Bytes), Handle: row.Username,
		ShowNSFWContributionsOnProfile: row.ShowNsfwContributionsOnProfile,
	}, nil
}

// ChangeEmail keeps a verified address in use until the link sent to the new one is opened
func (s *Service) ChangeEmail(ctx context.Context, token, rawEmail, password string) (api.Account, error) {
	email, err := normalizeEmail(rawEmail)
	if err != nil {
		return api.Account{}, err
	}
	hash, ok := credentialHash(token)
	if !ok {
		return api.Account{}, ErrUnauthorized
	}
	verificationToken, verificationHash, err := newCredential()
	if err != nil {
		return api.Account{}, err
	}
	now := time.Now()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return api.Account{}, fmt.Errorf("begin email change: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)

	current, err := queries.UserBySessionHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return api.Account{}, ErrUnauthorized
	}
	if err != nil {
		return api.Account{}, fmt.Errorf("read account: %w", err)
	}
	verified := current.EmailVerifiedAt.Valid
	if verified && current.Email.String == email {
		return api.Account{}, ErrEmailUnchanged
	}
	pending, err := queries.PendingEmailForUser(ctx, current.ID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return api.Account{}, fmt.Errorf("read pending email: %w", err)
	}
	if verified && pending != email {
		if err := s.confirmPassword(ctx, uuid.UUID(current.ID.Bytes), password); err != nil {
			return api.Account{}, err
		}
	}
	if _, err := queries.LockEmail(ctx, email); err != nil {
		return api.Account{}, fmt.Errorf("lock email: %w", err)
	}
	claimed, err := queries.VerifiedEmailExists(ctx, text(email))
	if err != nil {
		return api.Account{}, fmt.Errorf("check email: %w", err)
	}
	if claimed {
		return api.Account{}, ErrEmailUnavailable
	}
	if err := checkBarred(ctx, tx, emailHash(email)); err != nil {
		return api.Account{}, err
	}
	held := current.Email
	if !verified {
		updated, err := queries.UpdateUnverifiedEmail(ctx, db.UpdateUnverifiedEmailParams{
			ID:    current.ID,
			Email: text(email),
		})
		if err != nil {
			return api.Account{}, fmt.Errorf("change email: %w", err)
		}
		held = updated.Email
	}
	if err := queries.DeleteVerificationTokensForUser(ctx, current.ID); err != nil {
		return api.Account{}, fmt.Errorf("clear old verification: %w", err)
	}
	if err := queries.InsertEmailVerificationToken(ctx, db.InsertEmailVerificationTokenParams{
		TokenHash: verificationHash,
		UserID:    current.ID,
		Email:     email,
		ExpiresAt: timestamptz(now.Add(verificationLifetime)),
	}); err != nil {
		return api.Account{}, fmt.Errorf("store verification: %w", err)
	}
	link := s.siteURL + "/verify-email?token=" + url.QueryEscape(verificationToken)
	if err := s.sender.SendVerification(ctx, email, link); err != nil {
		return api.Account{}, fmt.Errorf("send verification: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return api.Account{}, fmt.Errorf("commit email change: %w", err)
	}
	return accountFrom(accountRecord{
		ID: current.ID, Handle: current.Username, Email: held,
		Verified: current.EmailVerifiedAt, HasPassword: current.HasPassword,
		DiscordLinked: current.DiscordLinked, Role: api.Role(current.Role),
	}), nil
}

// SetPassword asks for the current password when there is one, and signs out every other device
func (s *Service) SetPassword(ctx context.Context, sessionToken, currentPassword, password string) (api.Account, error) {
	if err := validatePassword(password); err != nil {
		return api.Account{}, err
	}
	current, err := s.Current(ctx, sessionToken)
	if err != nil {
		return api.Account{}, err
	}
	if current == nil {
		return api.Account{}, ErrUnauthorized
	}
	if err := s.confirmPassword(ctx, current.ID, currentPassword); err != nil {
		return api.Account{}, err
	}
	if err := s.replacePassword(ctx, db.New(s.pool), uuidValue(current.ID), password); err != nil {
		return api.Account{}, err
	}
	if err := s.SignOutOthers(ctx, current.ID, sessionToken); err != nil {
		return api.Account{}, err
	}
	notice := noticePasswordAdded
	if current.HasPassword {
		notice = noticePasswordChanged
	}
	s.Tell(ctx, current.ID, notice)
	current.HasPassword = true
	return *current, nil
}

func (s *Service) RequestPasswordReset(ctx context.Context, rawEmail string) error {
	email, err := normalizeEmail(rawEmail)
	if err != nil {
		return nil
	}
	userID, err := db.New(s.pool).VerifiedUserIDByEmail(ctx, text(email))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("find password reset account: %w", err)
	}
	token, hash, err := newCredential()
	if err != nil {
		return err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin password reset: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	if err := queries.DeletePasswordResetForUser(ctx, userID); err != nil {
		return fmt.Errorf("clear old password reset: %w", err)
	}
	if err := queries.InsertPasswordReset(ctx, db.InsertPasswordResetParams{
		TokenHash: hash,
		UserID:    userID,
		ExpiresAt: timestamptz(time.Now().Add(passwordResetLifetime)),
	}); err != nil {
		return fmt.Errorf("store password reset: %w", err)
	}
	link := s.siteURL + "/reset-password?token=" + url.QueryEscape(token)
	if err := s.sender.SendPasswordReset(ctx, email, link); err != nil {
		return fmt.Errorf("send password reset: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit password reset: %w", err)
	}
	return nil
}

func (s *Service) CompletePasswordReset(ctx context.Context, token, password string) error {
	if err := validatePassword(password); err != nil {
		return err
	}
	hash, ok := credentialHash(token)
	if !ok {
		return ErrPasswordReset
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin password reset completion: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	userID, err := queries.TakePasswordReset(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrPasswordReset
	}
	if err != nil {
		return fmt.Errorf("take password reset: %w", err)
	}
	if err := s.replacePassword(ctx, queries, userID, password); err != nil {
		return err
	}
	if err := queries.DeleteSessionsForUser(ctx, userID); err != nil {
		return fmt.Errorf("sign out every device: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit password reset completion: %w", err)
	}
	s.Tell(ctx, uuid.UUID(userID.Bytes), noticePasswordChanged)
	return nil
}

func orderedHandles(first, second string) []string {
	if first < second {
		return []string{first, second}
	}
	return []string{second, first}
}

func normalizeEmail(raw string) (string, error) {
	normalized := strings.ToLower(strings.TrimSpace(raw))
	parsed, err := mail.ParseAddress(normalized)
	if err != nil || parsed.Address != normalized || len(normalized) > 254 {
		return "", FieldError{
			Field:   "email",
			Message: "Email address needs to look like name@example.com.",
		}
	}
	return normalized, nil
}

func validateHandle(handle string) error {
	if len(handle) < 3 || len(handle) > 32 {
		return FieldError{Field: "handle", Message: "Handle needs to be 3 to 32 characters."}
	}
	allDigits := true
	allPunctuation := true
	for _, char := range handle {
		if (char < 'a' || char > 'z') && (char < '0' || char > '9') && char != '.' && char != '_' {
			return FieldError{
				Field:   "handle",
				Message: "Handle can use lowercase letters, numbers, dots and underscores.",
			}
		}
		if char < '0' || char > '9' {
			allDigits = false
		}
		if char != '.' && char != '_' {
			allPunctuation = false
		}
	}
	if allDigits || allPunctuation {
		return FieldError{
			Field:   "handle",
			Message: "Handle needs at least one letter, or a mix of numbers and punctuation.",
		}
	}
	return nil
}

func newCredential() (string, []byte, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", nil, fmt.Errorf("make credential: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	hash := sha256.Sum256(raw)
	return token, hash[:], nil
}

func credentialHash(token string) ([]byte, bool) {
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil || len(raw) != 32 {
		return nil, false
	}
	hash := sha256.Sum256(raw)
	return hash[:], true
}

func passwordMaterial(password string) []byte {
	digest := sha256.Sum256([]byte(password))
	return digest[:]
}

type accountRecord struct {
	ID            pgtype.UUID
	Handle        string
	Email         pgtype.Text
	Verified      pgtype.Timestamptz
	HasPassword   bool
	DiscordLinked bool
	Role          api.Role
}

func accountFrom(row accountRecord) api.Account {
	if row.Role == "" {
		row.Role = api.RoleUser
	}
	account := api.Account{
		ID:            uuid.UUID(row.ID.Bytes),
		Handle:        row.Handle,
		EmailVerified: row.Verified.Valid,
		DiscordLinked: row.DiscordLinked,
		HasPassword:   row.HasPassword,
		Role:          row.Role,
	}
	if row.Email.Valid {
		account.Email = &row.Email.String
	}
	return account
}

func text(value string) pgtype.Text { return pgtype.Text{String: value, Valid: true} }

func uuidValue(value uuid.UUID) pgtype.UUID {
	return pgtype.UUID{Bytes: value, Valid: true}
}

func timestamptz(value time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: value, Valid: true}
}
