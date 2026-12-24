package staff

import (
	"time"

	"github.com/google/uuid"
)

type Action string

const (
	ActionRestrictProfile Action = "restrict_profile"
	ActionRestoreProfile  Action = "restore_profile"
	ActionTakeDown        Action = "take_down"
	ActionRestoreWork     Action = "restore_work"
	ActionTurnOffTwoStep  Action = "turn_off_two_step"
)

// RecordEntry leaves By or Handle empty when that account is gone
type RecordEntry struct {
	ID       uuid.UUID  `json:"id"`
	At       time.Time  `json:"at"`
	Action   Action     `json:"action"`
	By       string     `json:"by"`
	Handle   string     `json:"handle"`
	WorkID   *uuid.UUID `json:"workId,omitempty"`
	WorkName string     `json:"workName"`
	Reason   string     `json:"reason"`
}

type RecordActor struct {
	Handle string `json:"handle"`
	Count  int    `json:"count"`
}

type Record struct {
	Entries []RecordEntry `json:"entries"`
	Actors  []RecordActor `json:"actors"`
	More    bool          `json:"more"`
}

type Person struct {
	ID          uuid.UUID          `json:"-"`
	Handle      string             `json:"handle"`
	DisplayName string             `json:"displayName"`
	AvatarURL   string             `json:"avatarUrl,omitempty"`
	Role        string             `json:"role"`
	JoinedAt    time.Time          `json:"joinedAt"`
	TwoStep     bool               `json:"twoStep"`
	Email       string             `json:"email,omitempty"`
	Closing     bool               `json:"closing"`
	Restricted  *RestrictedProfile `json:"restricted,omitempty"`
	Works       int                `json:"works"`
	Reports     int                `json:"reports"`
}

type People struct {
	People     []Person `json:"people"`
	Everyone   int      `json:"everyone"`
	Restricted int      `json:"restricted"`
	Closing    int      `json:"closing"`
	More       bool     `json:"more"`
}

type PersonDetails struct {
	Person Person        `json:"person"`
	Record []RecordEntry `json:"record"`
}

type TurnOffTwoStepRequest struct {
	Reason string `json:"reason"`
}

type RestrictedProfile struct {
	Reason       string    `json:"reason"`
	RestrictedAt time.Time `json:"restrictedAt"`
	RestrictedBy *string   `json:"restrictedBy,omitempty"`
}

type RestrictProfileRequest struct {
	Reason string `json:"reason"`
}

type TakeDownWorkRequest struct {
	Reason string `json:"reason"`
}

// Report covers a run of days ending today and the same number of days before them
type Report struct {
	From     string       `json:"from"`
	Through  string       `json:"through"`
	Days     []ReportDay  `json:"days"`
	Before   []ReportDay  `json:"before"`
	TopWorks []ReportWork `json:"topWorks"`
}

type ReportDay struct {
	Day       string `json:"day"`
	Visits    int    `json:"visits"`
	Downloads int    `json:"downloads"`
	Sends     int    `json:"sends"`
	SignUps   int    `json:"signUps"`
	Publishes int    `json:"publishes"`
}

type ReportWork struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Type      string  `json:"type"`
	Cover     *string `json:"cover,omitempty"`
	Creator   string  `json:"creator"`
	Downloads int     `json:"downloads"`
	Before    int     `json:"before"`
}
