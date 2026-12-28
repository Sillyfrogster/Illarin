package setup

import (
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/support"
	"github.com/google/uuid"
)

type SetupPlace string

const (
	SetupPlaceDraft    SetupPlace = "draft"
	SetupPlaceListed   SetupPlace = "listed"
	SetupPlaceUnlisted SetupPlace = "unlisted"
)

// Waiting means edits visitors can't see yet
type SetupHead struct {
	ID         uuid.UUID          `json:"id"`
	IsOwner    bool               `json:"isOwner"`
	Maker      string             `json:"maker"`
	MakerStyle support.NameStyle  `json:"makerStyle,omitempty"`
	Name       string             `json:"name"`
	Note       string             `json:"note"`
	Place      SetupPlace         `json:"place"`
	Takedown   *page.WorkTakedown `json:"takedown,omitempty"`
	Waiting    bool               `json:"waiting"`
}

type Setup struct {
	SetupHead  `tstype:",extends"`
	Items      []SetupItem `json:"items"`
	Preference string      `json:"preference" tstype:"'hidden' | 'blurred' | 'shown'"`
}

// Work and Called are nil once the work is gone, except for the maker
type SetupItem struct {
	Work   *uuid.UUID       `json:"work,omitempty"`
	Words  string           `json:"words"`
	Called *SetupWorkName   `json:"called,omitempty"`
	Shown  *page.BrowseWork `json:"shown,omitempty"`
	Get    *SetupGet        `json:"get,omitempty"`
}

type SetupWorkName struct {
	Name string              `json:"name"`
	Type page.BrowseWorkType `json:"type"`
}

type SetupGet struct {
	ID                uuid.UUID                  `json:"id"`
	Name              string                     `json:"name"`
	Type              page.WorkDetailType        `json:"type"`
	AppFormats        []page.AppFormat           `json:"appFormats"`
	Downloads         []page.DownloadFormat      `json:"downloads"`
	HasPrivatePrompts bool                       `json:"hasPrivatePrompts"`
	LatestVersion     *page.RecordedVersion      `json:"latestVersion"`
	ReaderApp         *string                    `json:"readerApp,omitempty"`
	Apps              []connect.WorkConnectedApp `json:"apps"`
}

type SetupCard struct {
	SetupHead `tstype:",extends"`
	Count     int               `json:"count"`
	Works     []page.BrowseWork `json:"works"`
	Words     string            `json:"words,omitempty"`
	Hidden    bool              `json:"hidden,omitempty"`
	Has       bool              `json:"has,omitempty"`
}

type SetupList struct {
	Setups []SetupCard `json:"setups"`
}

type SetupsWithWork struct {
	Off    bool        `json:"off"`
	Setups []SetupCard `json:"setups"`
}

type SetupName struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type SetupNames struct {
	Setups []SetupName `json:"setups"`
}

type DeletedSetup struct {
	ID               uuid.UUID `json:"id"`
	Name             string    `json:"name"`
	DeletedAt        time.Time `json:"deletedAt"`
	RecoverableUntil time.Time `json:"recoverableUntil"`
}

type DeletedSetups struct {
	Setups []DeletedSetup `json:"setups"`
}

type SetupApps struct {
	Works map[uuid.UUID][]connect.WorkConnectedApp `json:"works" tstype:"{ [work: string]: WorkConnectedApp[] }"`
}

type SetupPage struct {
	Name  string         `json:"name"`
	Note  string         `json:"note"`
	Items []SetupPicking `json:"items"`
}

type SaveSetupRequest struct {
	SetupPage `tstype:",extends"`
	Removed   []uuid.UUID `json:"removed"`
}

type SetupPicking struct {
	Work  uuid.UUID `json:"work"`
	Words string    `json:"words"`
}

type NewSetup struct {
	ID uuid.UUID `json:"id"`
}

type AddToSetupRequest struct {
	Work uuid.UUID `json:"work"`
}

type SetupPlaceRequest struct {
	Place SetupPlace `json:"place"`
}

type HideSetupRequest struct {
	Hidden bool `json:"hidden"`
}

type SetupsOffRequest struct {
	Off bool `json:"off"`
}
