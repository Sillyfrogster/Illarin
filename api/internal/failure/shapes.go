package failure

import (
	"time"

	"github.com/google/uuid"
)

// Failure counts Days as spans of 24 hours, the last one ending now
type Failure struct {
	ID    uuid.UUID `json:"id"`
	What  string    `json:"what"`
	Place string    `json:"place"`
	Page  string    `json:"page"`
	Why   string    `json:"why"`
	First time.Time `json:"first"`
	Last  time.Time `json:"last"`
	Fixed bool      `json:"fixed"`
	Codes []string  `json:"codes"`
	Days  []int     `json:"days"`
}

type Failures struct {
	Failures []Failure `json:"failures"`
	Open     int       `json:"open"`
	Fixed    int       `json:"fixed"`
}

type PageFailureRequest struct {
	Page   string `json:"page"`
	Why    string `json:"why"`
	Digest string `json:"digest,omitempty"`
}

type PageFailureCode struct {
	Code string `json:"code"`
}
