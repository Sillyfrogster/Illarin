package notify

import (
	"time"

	"github.com/google/uuid"
)

type Notification struct {
	Work       *NotificationWork      `json:"work,omitempty"`
	Post       *NotificationPost      `json:"post,omitempty"`
	Setup      *NotificationSetup     `json:"setup,omitempty"`
	ErasedName *string                `json:"erasedName,omitempty"`
	By         *NotificationPerson    `json:"by,omitempty"`
	AppName    *string                `json:"appName,omitempty"`
	AppSaid    *string                `json:"appSaid,omitempty"`
	Claimant   *string                `json:"claimant,omitempty"`
	Review     *string                `json:"review,omitempty"`
	CreatedAt  time.Time              `json:"createdAt"`
	Id         uuid.UUID              `json:"id"`
	ReadAt     *time.Time             `json:"readAt,omitempty"`
	Reason     *string                `json:"reason,omitempty"`
	ReportedAt *time.Time             `json:"reportedAt,omitempty"`
	SendTo     *[]NotificationSendApp `json:"sendTo,omitempty"`
	Support    *NotificationSupport   `json:"support,omitempty"`
	Type       NotificationType       `json:"type"`
	Update     *NotificationUpdate    `json:"update,omitempty"`
}

type NotificationWork struct {
	Id    uuid.UUID `json:"id"`
	Name  string    `json:"name"`
	Type  string    `json:"type"`
	Cover *string   `json:"cover,omitempty"`
}

type NotificationPost struct {
	Slug    string  `json:"slug"`
	Title   string  `json:"title"`
	Picture *string `json:"picture,omitempty"`
}

type NotificationSetup struct {
	Id   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type NotificationSupport struct {
	Named bool       `json:"named"`
	Until *time.Time `json:"until,omitempty"`
}

type NotificationPerson struct {
	Handle  string  `json:"handle"`
	Name    string  `json:"name"`
	Picture *string `json:"picture,omitempty"`
}

type NotificationCursor struct {
	Before   time.Time `json:"before"`
	BeforeId uuid.UUID `json:"beforeId"`
}

type NotificationList struct {
	Items      []Notification      `json:"items"`
	NextCursor *NotificationCursor `json:"nextCursor,omitempty"`
}

type NotificationSendApp struct {
	AppName        string    `json:"appName"`
	ConnectedAppId uuid.UUID `json:"connectedAppId"`
	Name           string    `json:"name"`
	Waiting        bool      `json:"waiting"`
}

type NotificationType string

const (
	NotificationTypeWorkRestored      NotificationType = "work_restored"
	NotificationTypeWorkUpdated       NotificationType = "work_updated"
	NotificationTypeWorkPublished     NotificationType = "work_published"
	NotificationTypeWorkTakenDown     NotificationType = "work_taken_down"
	NotificationTypeProfileRestored   NotificationType = "profile_restored"
	NotificationTypeProfileRestricted NotificationType = "profile_restricted"
	NotificationTypeGitHubReleaseHeld NotificationType = "github_release_held"
	NotificationTypeWorkKeptDown      NotificationType = "work_kept_down"
	NotificationTypeWorkErased        NotificationType = "work_erased"
	NotificationTypeWorkMarkedAdult   NotificationType = "work_marked_adult"
	NotificationTypeWorkUnmarkedAdult NotificationType = "work_unmarked_adult"
	NotificationTypeReportActed       NotificationType = "report_acted"
	NotificationTypeReportCleared     NotificationType = "report_cleared"
	NotificationTypeWorkRecommended   NotificationType = "work_recommended"
	NotificationTypeDeliveryFailed    NotificationType = "delivery_failed"
	NotificationTypePostPublished     NotificationType = "post_published"
	NotificationTypeWorkInSetup       NotificationType = "work_in_setup"
	NotificationTypeSetupTakenDown    NotificationType = "setup_taken_down"
	NotificationTypeSetupRestored     NotificationType = "setup_restored"
	NotificationTypeSetupKeptDown     NotificationType = "setup_kept_down"
	NotificationTypeSupportGiven      NotificationType = "support_given"
)

type NotificationUpdate struct {
	Count        int     `json:"count"`
	Number       int     `json:"number"`
	Summary      string  `json:"summary"`
	VersionLabel *string `json:"versionLabel,omitempty"`
}

type UnreadNotifications struct {
	Count int `json:"count"`
}

type StoppedNotifications struct {
	Types []NotificationType `json:"types"`
}

type ListNotificationsParams struct {
	Limit    *int       `json:"limit,omitempty"`
	Before   *time.Time `json:"before,omitempty"`
	BeforeId *uuid.UUID `json:"beforeId,omitempty"`
}
