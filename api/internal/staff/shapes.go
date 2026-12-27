package staff

import (
	"encoding/json"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

type Action string

const (
	ActionRestrictProfile Action = "restrict_profile"
	ActionRestoreProfile  Action = "restore_profile"
	ActionTakeDown        Action = "take_down"
	ActionRestoreWork     Action = "restore_work"
	ActionTurnOffTwoStep  Action = "turn_off_two_step"
	ActionKeepDown        Action = "keep_down"
	ActionMarkAdult       Action = "mark_adult"
	ActionUnmarkAdult     Action = "unmark_adult"
	ActionClear           Action = "clear"
	ActionPassOn          Action = "pass_on"
	ActionSuspend         Action = "suspend"
	ActionEndSuspension   Action = "end_suspension"
	ActionCloseAccount    Action = "close_account"
	ActionReopenAccount   Action = "reopen_account"
	ActionAddModerator    Action = "add_moderator"
	ActionRemoveModerator Action = "remove_moderator"
	ActionAddAdmin        Action = "add_admin"
	ActionRemoveAdmin     Action = "remove_admin"
	ActionChangeAlerts    Action = "change_alerts"
	ActionEraseWork       Action = "erase_work"
	ActionSettleRequest   Action = "settle_request"
	ActionRefuseRequest   Action = "refuse_request"
	ActionAskSender       Action = "ask_sender"
	ActionPassRequest     Action = "pass_request"
	ActionAcceptCourtCase Action = "accept_court_case"
	ActionRefuseCourtCase Action = "refuse_court_case"
	ActionGiveSupport     Action = "give_support"
	ActionEndSupport      Action = "end_support"
)

// RecordEntry leaves By or Handle empty when that account is gone
type RecordEntry struct {
	ID       uuid.UUID  `json:"id"`
	At       time.Time  `json:"at"`
	Action   Action     `json:"action"`
	By       string     `json:"by"`
	Handle   string     `json:"handle"`
	WorkID   *uuid.UUID `json:"workId,omitempty"`
	SetupID  *uuid.UUID `json:"setupId,omitempty"`
	WorkName string     `json:"workName"`
	Reason   string     `json:"reason"`
	Until    *time.Time `json:"until,omitempty"`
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
	Owner       bool               `json:"owner"`
	JoinedAt    time.Time          `json:"joinedAt"`
	TwoStep     bool               `json:"twoStep"`
	Email       string             `json:"email,omitempty"`
	Closing     bool               `json:"closing"`
	Suspended   *LockDetails       `json:"suspended,omitempty"`
	Closed      *LockDetails       `json:"closed,omitempty"`
	Restricted  *RestrictedProfile `json:"restricted,omitempty"`
	Works       int                `json:"works"`
	Reports     int                `json:"reports"`
	Limits      []LimitHit         `json:"limits"`
}

// LimitHit is how often someone went over a limit, counted until they stay under it for a day
type LimitHit struct {
	Action string `json:"action" tstype:"'uploads' | 'pictures' | 'saves' | 'follows' | 'reports'"`
	Times  int    `json:"times"`
}

type People struct {
	People     []Person `json:"people"`
	Everyone   int      `json:"everyone"`
	Restricted int      `json:"restricted"`
	Closing    int      `json:"closing"`
	Suspended  int      `json:"suspended"`
	Closed     int      `json:"closed"`
	Limited    int      `json:"limited"`
	More       bool     `json:"more"`
}

type PersonDetails struct {
	Person Person        `json:"person"`
	Record []RecordEntry `json:"record"`
}

// LockDetails ends at Until: a suspension lifts then, and a closed account is erased
type LockDetails struct {
	Reason string     `json:"reason"`
	At     time.Time  `json:"at"`
	By     string     `json:"by"`
	Until  *time.Time `json:"until,omitempty"`
}

type SuspendRequest struct {
	Reason string `json:"reason"`
	Days   int    `json:"days"`
}

type CloseRequest struct {
	Reason string `json:"reason"`
	NoCopy bool   `json:"noCopy"`
}

type Member struct {
	Handle      string     `json:"handle"`
	DisplayName string     `json:"displayName"`
	AvatarURL   string     `json:"avatarUrl,omitempty"`
	Role        string     `json:"role" tstype:"'admin' | 'moderator'"`
	Owner       bool       `json:"owner"`
	TwoStep     bool       `json:"twoStep"`
	Since       *time.Time `json:"since,omitempty"`
}

// Until is empty when given support has no end
type SupportedPerson struct {
	Handle      string `json:"handle"`
	DisplayName string `json:"displayName"`
	AvatarURL   string `json:"avatarUrl,omitempty"`
	Months      int    `json:"months"`
	Paid        bool   `json:"paid"`
	Given       bool   `json:"given"`
	Until       string `json:"until,omitempty"`
	Named       bool   `json:"named"`
	Closed      bool   `json:"closed"`
	Suspended   bool   `json:"suspended"`
}

type SupportList struct {
	People        []SupportedPerson `json:"people"`
	PatreonPage   bool              `json:"patreonPage"`
	PatreonReadAt *time.Time        `json:"patreonReadAt,omitempty"`
}

type GiveSupportRequest struct {
	Months int    `json:"months"`
	Reason string `json:"reason"`
}

type EndSupportRequest struct {
	Reason string `json:"reason"`
}

type AlertKind string

const (
	AlertReports AlertKind = "reports"
	AlertTrouble AlertKind = "trouble"
)

// AlertChannel never holds the Discord address, since anyone who has it can post there
type AlertChannel struct {
	Kind    AlertKind `json:"kind"`
	Discord bool      `json:"discord"`
	Email   string    `json:"email"`
}

type Team struct {
	Members []Member       `json:"members"`
	Alerts  []AlertChannel `json:"alerts"`
}

type AlertRequest struct {
	Address string `json:"address"`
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

type ReportRequest struct {
	Reason   ReportReason `json:"reason"`
	Note     string       `json:"note"`
	Original string       `json:"original,omitempty"`
}

type ReportReason string

const (
	ReasonMinors        ReportReason = "minors"
	ReasonPerson        ReportReason = "person"
	ReasonHarmful       ReportReason = "harmful"
	ReasonHarassment    ReportReason = "harassment"
	ReasonStolen        ReportReason = "stolen"
	ReasonImpersonation ReportReason = "impersonation"
	ReasonAdult         ReportReason = "adult"
	ReasonSpam          ReportReason = "spam"
	ReasonOther         ReportReason = "other"
)

type Outcome string

const (
	OutcomeCleared     Outcome = "cleared"
	OutcomeTakenDown   Outcome = "taken_down"
	OutcomeMarkedAdult Outcome = "marked_adult"
	OutcomeRestored    Outcome = "restored"
	OutcomeKeptDown    Outcome = "kept_down"
	OutcomeRestricted  Outcome = "restricted"
	OutcomeSuspended   Outcome = "suspended"
	OutcomeClosed      Outcome = "closed"
)

// Type is "setup" for a setup
type CaseWork struct {
	ID      uuid.UUID `json:"id"`
	Name    string    `json:"name"`
	Type    string    `json:"type"`
	Cover   string    `json:"cover,omitempty"`
	Creator string    `json:"creator"`
	Adult   bool      `json:"adult"`
	Deleted bool      `json:"deleted"`
}

// Work is empty when the case is about a profile
type Case struct {
	ID          uuid.UUID    `json:"id"`
	OpenedAt    time.Time    `json:"openedAt"`
	Work        *CaseWork    `json:"work,omitempty"`
	Handle      string       `json:"handle"`
	DisplayName string       `json:"displayName"`
	AvatarURL   string       `json:"avatarUrl,omitempty"`
	Reason      ReportReason `json:"reason,omitempty"`
	Reports     int          `json:"reports"`
	Urgent      bool         `json:"urgent"`
	Again       bool         `json:"again"`
	PassedBy    string       `json:"passedBy,omitempty"`
	Outcome     Outcome      `json:"outcome,omitempty"`
	ClosedBy    string       `json:"closedBy,omitempty"`
	ClosedAt    *time.Time   `json:"closedAt,omitempty"`
}

type CaseCounts struct {
	Open     int        `json:"open"`
	Urgent   int        `json:"urgent"`
	Again    int        `json:"again"`
	Profiles int        `json:"profiles"`
	Oldest   *time.Time `json:"oldest,omitempty"`
}

type Cases struct {
	Cases  []Case     `json:"cases"`
	Counts CaseCounts `json:"counts"`
	More   bool       `json:"more"`
}

type CaseReport struct {
	By           string       `json:"by"`
	At           time.Time    `json:"at"`
	Reason       ReportReason `json:"reason"`
	Note         string       `json:"note"`
	Original     string       `json:"original,omitempty"`
	OriginalWork *CaseWork    `json:"originalWork,omitempty"`
}

type CaseNote struct {
	By   string    `json:"by"`
	At   time.Time `json:"at"`
	Note string    `json:"note"`
}

type CaseDetails struct {
	Case         Case          `json:"case"`
	Said         []CaseReport  `json:"said"`
	Passed       *CaseNote     `json:"passed,omitempty"`
	Asked        *CaseNote     `json:"asked,omitempty"`
	TakenDown    *CaseNote     `json:"takenDown,omitempty"`
	AdultByStaff bool          `json:"adultByStaff"`
	Biography    string        `json:"biography,omitempty"`
	PublishedAt  *time.Time    `json:"publishedAt,omitempty"`
	Downloads    int           `json:"downloads"`
	Record       []RecordEntry `json:"record"`
}

type DecisionRequest struct {
	Reason string `json:"reason"`
}

type EraseRequest struct {
	Name   string `json:"name"`
	Reason string `json:"reason"`
}

// SharedFile is a work, a profile or a blog post that uses the same file; ID is a handle for a profile
type SharedFile struct {
	Kind  string `json:"kind" tstype:"'work' | 'profile' | 'post'"`
	ID    string `json:"id"`
	Name  string `json:"name"`
	Owner string `json:"owner"`
}

type AskAgainRequest struct {
	Note string `json:"note"`
}

type Takedown struct {
	Work   CaseWork          `json:"work"`
	Reason string            `json:"reason"`
	By     string            `json:"by"`
	At     time.Time         `json:"at"`
	Step   page.TakedownStep `json:"step"`
	CaseID *uuid.UUID        `json:"caseId,omitempty"`
}

type Takedowns struct {
	Works []Takedown `json:"works"`
	All   int        `json:"all"`
	Asked int        `json:"asked"`
	Final int        `json:"final"`
	More  bool       `json:"more"`
}

type FileText struct {
	Name string `json:"name"`
	Text string `json:"text"`
}

type FilePicture struct {
	Thumb  string `json:"thumb"`
	Detail string `json:"detail"`
}

// File leaves the text of private prompts out
type File struct {
	Parts    map[string]part.WorkPart `json:"parts"`
	Look     json.RawMessage          `json:"look" tstype:"{ [key: string]: unknown }"`
	Unseen   []FileText               `json:"unseen"`
	Pictures []FilePicture            `json:"pictures"`
}
