// Package staff holds what staff see and decide about accounts and works, and the record of it
package staff

import (
	"errors"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrProfileNotFound = errors.New("profile does not exist")
	ErrNotRestricted   = errors.New("profile is not restricted")
	ErrInvalidReason   = errors.New("invalid reason")
	ErrWorkNotFound    = errors.New("work not found")
	ErrCaseNotFound    = errors.New("case not found or already decided")
	ErrOwnWork         = errors.New("a moderator cannot decide about their own account or work")
)

type Service struct {
	pool    *pgxpool.Pool
	works   *work.Service
	linkKey []byte
	sender  account.EmailSender
}

// linkKey signs the private links of takedown requests
func NewService(works *work.Service, linkKey []byte, sender account.EmailSender) *Service {
	return &Service{pool: works.Pool(), works: works, linkKey: append([]byte(nil), linkKey...), sender: sender}
}

func uuidToPgtype(u uuid.UUID) pgtype.UUID {
	return pgtype.UUID{Bytes: u, Valid: true}
}

func textToPgtype(s string) pgtype.Text {
	return pgtype.Text{String: s, Valid: true}
}
