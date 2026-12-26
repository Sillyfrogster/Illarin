package version

import (
	"time"

	"github.com/google/uuid"
)

type Version struct {
	ID             uuid.UUID
	WorkID         uuid.UUID
	Number         int
	RecordedAt     time.Time
	VersionLabel   string
	Summary        string
	Notes          string
	ContentChanged bool
}
