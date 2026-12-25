package account

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"rsc.io/qr"
)

const (
	twoStepPeriod      = 30
	twoStepSecretBytes = 20
	backupCodeCount    = 10
	backupCodeLength   = 10
	backupAlphabet     = "abcdefghjkmnpqrstuvwxyz23456789"
	secondStepLifetime = 10 * time.Minute
)

var (
	ErrTwoStepOn       = errors.New("two-step sign-in is already on")
	ErrTwoStepOff      = errors.New("two-step sign-in is not on")
	ErrCode            = errors.New("the code is not correct")
	ErrSecondStepEnded = errors.New("the wait for a second step is over")
)

var authenticatorKey = base32.StdEncoding.WithPadding(base32.NoPadding)

// TwoStepSetup holds the key to type and the same key as a QR code, drawn as one SVG path
type TwoStepSetup struct {
	Key    string
	QRPath string
	QRSize int
}

func (s *Service) BeginTwoStep(ctx context.Context, userID uuid.UUID) (TwoStepSetup, error) {
	queries := db.New(s.pool)
	owner, err := queries.TwoStepForUser(ctx, uuidValue(userID))
	if err != nil {
		return TwoStepSetup{}, fmt.Errorf("read two-step sign-in: %w", err)
	}
	secret := make([]byte, twoStepSecretBytes)
	if _, err := rand.Read(secret); err != nil {
		return TwoStepSetup{}, fmt.Errorf("make two-step secret: %w", err)
	}
	sealed, err := s.sealing.Seal(secret)
	if err != nil {
		return TwoStepSetup{}, err
	}
	saved, err := queries.SetTwoStepSecret(ctx, db.SetTwoStepSecretParams{ID: uuidValue(userID), TwoStepSecret: sealed})
	if err != nil {
		return TwoStepSetup{}, fmt.Errorf("save two-step secret: %w", err)
	}
	if saved == 0 {
		return TwoStepSetup{}, ErrTwoStepOn
	}
	key := authenticatorKey.EncodeToString(secret)
	address := "otpauth://totp/" + url.PathEscape("Illarin:"+owner.Username) +
		"?secret=" + key + "&issuer=Illarin"
	code, err := qr.Encode(address, qr.M)
	if err != nil {
		return TwoStepSetup{}, fmt.Errorf("draw two-step code: %w", err)
	}
	var path strings.Builder
	for y := range code.Size {
		for x := range code.Size {
			if code.Black(x, y) {
				fmt.Fprintf(&path, "M%d %dh1v1h-1z", x, y)
			}
		}
	}
	return TwoStepSetup{Key: key, QRPath: path.String(), QRSize: code.Size}, nil
}

func (s *Service) TurnOnTwoStep(ctx context.Context, userID uuid.UUID, code string) ([]string, error) {
	owner, err := db.New(s.pool).TwoStepForUser(ctx, uuidValue(userID))
	if err != nil {
		return nil, fmt.Errorf("read two-step sign-in: %w", err)
	}
	if owner.TwoStepSince.Valid {
		return nil, ErrTwoStepOn
	}
	if err := s.useCode(ctx, userID, code, false); err != nil {
		return nil, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin two-step sign-in: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	turned, err := queries.TurnOnTwoStep(ctx, uuidValue(userID))
	if err != nil {
		return nil, fmt.Errorf("turn on two-step sign-in: %w", err)
	}
	if turned == 0 {
		return nil, ErrTwoStepOn
	}
	codes, err := replaceBackupCodes(ctx, queries, userID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit two-step sign-in: %w", err)
	}
	s.Tell(ctx, userID, noticeTwoStepOn)
	return codes, nil
}

func (s *Service) TurnOffTwoStep(ctx context.Context, userID uuid.UUID, code string) error {
	if err := s.useCode(ctx, userID, code, true); err != nil {
		return err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin two-step removal: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := RemoveTwoStep(ctx, db.New(tx), userID); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit two-step removal: %w", err)
	}
	s.Tell(ctx, userID, noticeTwoStepOff)
	return nil
}

// RemoveTwoStep forgets the authenticator key and the backup codes together
func RemoveTwoStep(ctx context.Context, queries *db.Queries, userID uuid.UUID) error {
	if err := queries.TurnOffTwoStep(ctx, uuidValue(userID)); err != nil {
		return fmt.Errorf("turn off two-step sign-in: %w", err)
	}
	if err := queries.DeleteBackupCodes(ctx, uuidValue(userID)); err != nil {
		return fmt.Errorf("remove backup codes: %w", err)
	}
	return nil
}

func (s *Service) NewBackupCodes(ctx context.Context, userID uuid.UUID, code string) ([]string, error) {
	if err := s.useCode(ctx, userID, code, true); err != nil {
		return nil, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin new backup codes: %w", err)
	}
	defer tx.Rollback(ctx)
	codes, err := replaceBackupCodes(ctx, db.New(tx), userID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit new backup codes: %w", err)
	}
	return codes, nil
}

// admit starts a session, or a wait for the second step when the account asks for one
func (s *Service) admit(ctx context.Context, queries *db.Queries, current api.Account, device string) (Entry, error) {
	id := uuidValue(current.ID)
	owner, err := queries.TwoStepForUser(ctx, id)
	if err != nil {
		return Entry{}, fmt.Errorf("read two-step sign-in: %w", err)
	}
	if !owner.TwoStepSince.Valid {
		token, expires, err := insertSession(ctx, queries, id, device)
		return Entry{Account: current, Token: token, Expires: expires}, err
	}
	token, hash, err := newCredential()
	if err != nil {
		return Entry{}, err
	}
	expires := time.Now().Add(secondStepLifetime)
	if err := queries.DeleteExpiredSecondSteps(ctx); err != nil {
		return Entry{}, fmt.Errorf("clear old second steps: %w", err)
	}
	if err := queries.InsertSecondStep(ctx, db.InsertSecondStepParams{
		TokenHash: hash, UserID: id, ExpiresAt: timestamptz(expires),
	}); err != nil {
		return Entry{}, fmt.Errorf("store second step: %w", err)
	}
	return Entry{Token: token, Expires: expires, SecondStep: true}, nil
}

func (s *Service) FinishSecondStep(ctx context.Context, token, code, device string) (Entry, error) {
	hash, ok := credentialHash(token)
	if !ok {
		return Entry{}, ErrSecondStepEnded
	}
	queries := db.New(s.pool)
	userID, err := queries.SecondStepUser(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Entry{}, ErrSecondStepEnded
	}
	if err != nil {
		return Entry{}, fmt.Errorf("read second step: %w", err)
	}
	if err := s.useCode(ctx, uuid.UUID(userID.Bytes), code, true); err != nil {
		return Entry{}, err
	}
	taken, err := queries.DeleteSecondStep(ctx, hash)
	if err != nil {
		return Entry{}, fmt.Errorf("finish second step: %w", err)
	}
	if taken == 0 {
		return Entry{}, ErrSecondStepEnded
	}
	session, expires, err := insertSession(ctx, queries, userID, device)
	if err != nil {
		return Entry{}, err
	}
	current, err := s.Current(ctx, session)
	if err != nil {
		return Entry{}, err
	}
	if current == nil {
		return Entry{}, ErrSecondStepEnded
	}
	return Entry{Account: *current, Token: session, Expires: expires}, nil
}

// useCode takes a code from the authenticator app, or a backup code when the account is already set up
func (s *Service) useCode(ctx context.Context, userID uuid.UUID, code string, setUp bool) error {
	key := failureKey("code", userID.String())
	if err := s.checkWait(ctx, key); err != nil {
		return err
	}
	queries := db.New(s.pool)
	owner, err := queries.TwoStepForUser(ctx, uuidValue(userID))
	if err != nil {
		return fmt.Errorf("read two-step sign-in: %w", err)
	}
	if len(owner.TwoStepSecret) == 0 || (setUp && !owner.TwoStepSince.Valid) {
		return ErrTwoStepOff
	}
	accepted, err := s.spendCode(ctx, queries, userID, owner.TwoStepSecret, code, setUp)
	if err != nil {
		return err
	}
	if !accepted {
		return s.countFailure(ctx, key, ErrCode)
	}
	return s.clearFailures(ctx, key)
}

func (s *Service) spendCode(
	ctx context.Context, queries *db.Queries, userID uuid.UUID, sealed []byte, code string, setUp bool,
) (bool, error) {
	id := uuidValue(userID)
	typed := strings.ToLower(strings.NewReplacer(" ", "", "-", "").Replace(code))
	if len(typed) == backupCodeLength && setUp {
		used, err := queries.UseBackupCode(ctx, db.UseBackupCodeParams{UserID: id, CodeHash: backupCodeHash(userID, typed)})
		if err != nil {
			return false, fmt.Errorf("use backup code: %w", err)
		}
		return used > 0, nil
	}
	secret, err := s.sealing.Open(sealed)
	if err != nil {
		return false, fmt.Errorf("open two-step secret: %w", err)
	}
	step, ok := matchingStep(secret, typed, time.Now())
	if !ok {
		return false, nil
	}
	used, err := queries.UseTwoStepStep(ctx, db.UseTwoStepStepParams{ID: id, TwoStepLastStep: step})
	if err != nil {
		return false, fmt.Errorf("use two-step code: %w", err)
	}
	return used > 0, nil
}

// a phone's clock may be half a minute off either way
func matchingStep(secret []byte, code string, now time.Time) (int64, bool) {
	current := now.Unix() / twoStepPeriod
	for _, step := range []int64{current, current - 1, current + 1} {
		if subtle.ConstantTimeCompare([]byte(authenticatorCode(secret, step)), []byte(code)) == 1 {
			return step, true
		}
	}
	return 0, false
}

func authenticatorCode(secret []byte, step int64) string {
	mac := hmac.New(sha1.New, secret)
	_ = binary.Write(mac, binary.BigEndian, step)
	sum := mac.Sum(nil)
	at := sum[len(sum)-1] & 0x0f
	return fmt.Sprintf("%06d", (binary.BigEndian.Uint32(sum[at:at+4])&0x7fffffff)%1_000_000)
}

func replaceBackupCodes(ctx context.Context, queries *db.Queries, userID uuid.UUID) ([]string, error) {
	codes := make([]string, backupCodeCount)
	hashes := make([][]byte, backupCodeCount)
	for at := range codes {
		plain, err := newBackupCode()
		if err != nil {
			return nil, err
		}
		codes[at] = plain[:backupCodeLength/2] + "-" + plain[backupCodeLength/2:]
		hashes[at] = backupCodeHash(userID, plain)
	}
	if err := queries.DeleteBackupCodes(ctx, uuidValue(userID)); err != nil {
		return nil, fmt.Errorf("remove old backup codes: %w", err)
	}
	if err := queries.InsertBackupCodes(ctx, db.InsertBackupCodesParams{
		UserID: pgtype.UUID{Bytes: userID, Valid: true}, CodeHashes: hashes,
	}); err != nil {
		return nil, fmt.Errorf("save backup codes: %w", err)
	}
	return codes, nil
}

func newBackupCode() (string, error) {
	var code strings.Builder
	letter := make([]byte, 1)
	for code.Len() < backupCodeLength {
		if _, err := rand.Read(letter); err != nil {
			return "", fmt.Errorf("make backup code: %w", err)
		}
		if int(letter[0]) < 256/len(backupAlphabet)*len(backupAlphabet) {
			code.WriteByte(backupAlphabet[int(letter[0])%len(backupAlphabet)])
		}
	}
	return code.String(), nil
}

func backupCodeHash(userID uuid.UUID, code string) []byte {
	hash := sha256.Sum256(append(userID[:], code...))
	return hash[:]
}
