package notify

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Type names one type of notification in the closed set Illarin sends.
type Type string

const (
	WorkTakenDown     Type = "work_taken_down"
	WorkRestored      Type = "work_restored"
	WorkUpdated       Type = "work_updated"
	WorkPublished     Type = "work_published"
	ProfileRestricted Type = "profile_restricted"
	ProfileRestored   Type = "profile_restored"
	GitHubReleaseHeld Type = "github_release_held"
	WorkKeptDown      Type = "work_kept_down"
	WorkErased        Type = "work_erased"
	WorkMarkedAdult   Type = "work_marked_adult"
	WorkUnmarkedAdult Type = "work_unmarked_adult"
	ReportActed       Type = "report_acted"
	ReportCleared     Type = "report_cleared"
	WorkRecommended   Type = "work_recommended"
	DeliveryFailed    Type = "delivery_failed"
	PostPublished     Type = "post_published"
	WorkInSetup       Type = "work_in_setup"
	SetupTakenDown    Type = "setup_taken_down"
	SetupRestored     Type = "setup_restored"
	SetupKeptDown     Type = "setup_kept_down"
	SupportGiven      Type = "support_given"
)

// text kept as it read when the change happened
type Words struct {
	WorkName       string     `json:"workName,omitempty"`
	Reason         string     `json:"reason,omitempty"`
	UpdateNumber   int        `json:"updateNumber,omitempty"`
	VersionLabel   string     `json:"versionLabel,omitempty"`
	Summary        string     `json:"summary,omitempty"`
	ReportedAt     *time.Time `json:"reportedAt,omitempty"`
	AppName        string     `json:"appName,omitempty"`
	AppSaid        string     `json:"appSaid,omitempty"`
	ConnectedAppID *uuid.UUID `json:"connectedAppId,omitempty"`
	Claimant       string     `json:"claimant,omitempty"`
	Claims         int        `json:"claims,omitempty"`
	Picture        bool       `json:"picture,omitempty"`
	Until          *time.Time `json:"until,omitempty"`
	Named          bool       `json:"named,omitempty"`
}

// without an account it goes to the followers of the work or its creator, or to everyone for a post
type Event struct {
	Type    Type
	Account *uuid.UUID
	Work    *uuid.UUID
	Post    *uuid.UUID
	Setup   *uuid.UUID
	By      *uuid.UUID
	Wait    time.Duration
	Words   Words
}

// Record writes the event in the caller's transaction, so it exists exactly when the change commits.
func Record(ctx context.Context, tx pgx.Tx, event Event) error {
	words, err := json.Marshal(event.Words)
	if err != nil {
		return fmt.Errorf("encode the notification's words: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		insert into notification_events (id, type, account_id, work_id, words, by_id, recorded_at, post_id, setup_id)
		values ($1, $2, $3, $4, $5, $6, now() + $7::interval, $8, $9)
	`, uuid.New(), event.Type, event.Account, event.Work, words, event.By, event.Wait, event.Post, event.Setup); err != nil {
		return fmt.Errorf("record a notification event: %w", err)
	}
	return nil
}
