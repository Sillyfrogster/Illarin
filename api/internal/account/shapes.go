package account

import (
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/support"
	"github.com/google/uuid"
)

func (e NsfwPreferenceRequestPreference) Valid() bool {
	switch e {
	case NsfwPreferenceRequestPreferenceBlurred:
		return true
	case NsfwPreferenceRequestPreferenceHidden:
		return true
	case NsfwPreferenceRequestPreferenceShown:
		return true
	default:
		return false
	}
}

type Account struct {
	DiscordLinked bool        `json:"discordLinked"`
	Email         *string     `json:"email" tstype:"string | null,required"`
	EmailVerified bool        `json:"emailVerified"`
	Handle        string      `json:"handle"`
	HasPassword   bool        `json:"hasPassword"`
	Id            uuid.UUID   `json:"id"`
	Role          AccountRole `json:"role"`
}

type AccountRole string

const (
	AccountRoleAdmin     AccountRole = "admin"
	AccountRoleModerator AccountRole = "moderator"
	AccountRoleUser      AccountRole = "user"
)

type ChangeEmailRequest struct {
	Email    string `json:"email"`
	Password string `json:"password,omitempty"`
}

type CodeRequest struct {
	Code string `json:"code"`
}

// SignInAnswer has no account yet when the sign-in still needs a code
type SignInAnswer struct {
	Account    *Account `json:"account,omitempty"`
	SecondStep bool     `json:"secondStep"`
}

type TwoStepSetupAnswer struct {
	Key    string `json:"key"`
	QrPath string `json:"qrPath"`
	QrSize int    `json:"qrSize"`
}

type BackupCodes struct {
	Codes []string `json:"codes"`
}

// AccountLock is a suspension, or an account that staff closed, which goes at closesAt
type AccountLock struct {
	Closed  bool       `json:"closed"`
	Reason  string     `json:"reason"`
	Until   *time.Time `json:"until,omitempty"`
	MayCopy bool       `json:"mayCopy"`
}

type CloseAccountRequest struct {
	Password string `json:"password,omitempty"`
}

type AgeRequest struct {
	Adult *bool `json:"adult" tstype:"boolean,required"`
}

type SignedInDevice struct {
	Id         uuid.UUID `json:"id"`
	Name       string    `json:"name"`
	Here       bool      `json:"here"`
	SignedInAt time.Time `json:"signedInAt"`
	LastUsedAt time.Time `json:"lastUsedAt"`
}

type AccountSecurity struct {
	PendingEmail string           `json:"pendingEmail,omitempty"`
	TwoStep      bool             `json:"twoStep"`
	CodesLeft    int64            `json:"codesLeft"`
	Devices      []SignedInDevice `json:"devices"`
}

type CompletePasswordResetRequest struct {
	Password string `json:"password"`
	Token    string `json:"token"`
}

type NsfwPreferenceRequest struct {
	Preference NsfwPreferenceRequestPreference `json:"preference"`
}

type NsfwPreferenceRequestPreference string

const (
	NsfwPreferenceRequestPreferenceBlurred NsfwPreferenceRequestPreference = "blurred"
	NsfwPreferenceRequestPreferenceHidden  NsfwPreferenceRequestPreference = "hidden"
	NsfwPreferenceRequestPreferenceShown   NsfwPreferenceRequestPreference = "shown"
)

type PasswordRequest struct {
	Current  string `json:"current,omitempty"`
	Password string `json:"password"`
}

type PasswordResetRequest struct {
	Email string `json:"email"`
}

type RenameHandleRequest struct {
	Handle string `json:"handle"`
}

type SessionState struct {
	User        *Account          `json:"user" tstype:"Account | null,required"`
	Owner       bool              `json:"owner"`
	TwoStep     bool              `json:"twoStep"`
	Adult       bool              `json:"adult"`
	Writer      bool              `json:"writer"`
	DisplayName string            `json:"displayName,omitempty"`
	AvatarUrl   string            `json:"avatarUrl,omitempty"`
	Support     *support.Standing `json:"support,omitempty"`
	SiteColor   support.SiteColor `json:"siteColor,omitempty"`
	ClosesAt    *time.Time        `json:"closesAt,omitempty"`
	Lock        *AccountLock      `json:"lock,omitempty"`
}

type SignInRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type SignUpRequest struct {
	Email    string `json:"email"`
	Handle   string `json:"handle"`
	Password string `json:"password"`
	Adult    bool   `json:"adult,omitempty"`
}

type AppPreferenceRequest struct {
	App string `json:"app"`
}

// ReaderPreferences holds an app id, "any", or null when the reader has not said
type ReaderPreferences struct {
	App            *string                         `json:"app" tstype:"string | null,required"`
	NsfwPreference NsfwPreferenceRequestPreference `json:"nsfwPreference"`
}

type VerifyEmailRequest struct {
	Token string `json:"token"`
}

type BeginDiscordParams struct {
	Intent   *BeginDiscordParamsIntent `json:"intent,omitempty"`
	ReturnTo *string                   `json:"returnTo,omitempty"`
	Adult    *bool                     `json:"adult,omitempty"`
}

type CompleteDiscordParams struct {
	State string  `json:"state"`
	Code  *string `json:"code,omitempty"`
	Error *string `json:"error,omitempty"`
}

type BeginDiscordParamsIntent string

const (
	BeginDiscordParamsIntentAttach BeginDiscordParamsIntent = "attach"
	BeginDiscordParamsIntentSignIn BeginDiscordParamsIntent = "sign-in"
)
