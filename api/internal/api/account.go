package api

import (
	"time"

	"github.com/google/uuid"
)

// Account is a person's account as every feature sees it
type Account struct {
	ID            uuid.UUID
	Handle        string
	Email         *string
	EmailVerified bool
	DiscordLinked bool
	HasPassword   bool
	Role          Role
	Owner         bool
	TwoStep       bool
	Adult         bool
	ClosesAt      *time.Time
	Lock          *Lock
}

// Lock keeps an account out. A suspension with no Until lasts until staff end it
type Lock struct {
	Closed  bool
	Reason  string
	Until   *time.Time
	MayCopy bool
}

type Role string

const (
	RoleUser      Role = "user"
	RoleModerator Role = "moderator"
	RoleAdmin     Role = "admin"
)
