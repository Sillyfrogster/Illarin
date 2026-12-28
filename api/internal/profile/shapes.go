package profile

import (
	"encoding/json"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/support"
	"github.com/google/uuid"
)

type ProfileLink struct {
	Address string `json:"address"`
	Label   string `json:"label"`
}

type SaveProfileRequest struct {
	Biography    string               `json:"biography"`
	ContactEmail string               `json:"contactEmail"`
	DisplayName  string               `json:"displayName"`
	Links        []ProfileLink        `json:"links"`
	Look         json.RawMessage      `json:"look,omitempty" tstype:"{ [key: string]: unknown }"`
	Reviews      map[uuid.UUID]string `json:"reviews" tstype:"{ [workId: string]: string }"`
	Status       string               `json:"status"`
}

type SaveFeaturedRequest struct {
	WorkIds []uuid.UUID `json:"workIds"`
}

type AddRecommendationRequest struct {
	WorkId uuid.UUID `json:"workId"`
}

type Profile struct {
	Avatar              *ProfilePicture      `json:"avatar,omitempty"`
	Banner              *ProfilePicture      `json:"banner,omitempty"`
	Biography           string               `json:"biography"`
	ContactEmail        string               `json:"contactEmail"`
	DisplayName         string               `json:"displayName"`
	Featured            []page.BrowseWork    `json:"featured"`
	Followers           int                  `json:"followers"`
	Following           *bool                `json:"following,omitempty"`
	Handle              string               `json:"handle"`
	Id                  uuid.UUID            `json:"id"`
	IsOwner             bool                 `json:"isOwner"`
	Links               []ProfileLink        `json:"links"`
	Look                json.RawMessage      `json:"look" tstype:"{ [key: string]: unknown }"`
	RecentVersions      []RecentVersion      `json:"recentVersions"`
	Recommendations     []page.BrowseWork    `json:"recommendations"`
	RecommendationCount int                  `json:"recommendationCount"`
	Restricted          bool                 `json:"restricted"`
	Reviews             map[uuid.UUID]string `json:"reviews" tstype:"{ [workId: string]: string }"`
	Status              string               `json:"status"`
	Support             *support.Standing    `json:"support,omitempty"`
	Tint                string               `json:"tint"`
	Works               int                  `json:"works"`
}

type ProfilePicture struct {
	Height    int    `json:"height"`
	Url       string `json:"url"`
	MovingUrl string `json:"movingUrl,omitempty"`
	Width     int    `json:"width"`
}

type RecentVersion struct {
	Cover        *string   `json:"cover" tstype:"string | null,required"`
	Initial      bool      `json:"initial"`
	Number       int       `json:"number"`
	RecordedAt   time.Time `json:"recordedAt"`
	Summary      string    `json:"summary"`
	VersionLabel string    `json:"versionLabel"`
	WorkId       uuid.UUID `json:"workId"`
	WorkName     string    `json:"workName"`
	WorkType     string    `json:"workType"`
}

type CreatorFollow struct {
	Followers int  `json:"followers"`
	Following bool `json:"following"`
}

// only the days on which something happened are listed
type CreatorStats struct {
	Days     []StatDay     `json:"days"`
	Since    string        `json:"since"`
	Until    string        `json:"until"`
	Versions []StatVersion `json:"versions"`
}

// WorkId is null when the creator themselves was followed
type StatDay struct {
	Day       string     `json:"day"`
	Downloads int        `json:"downloads"`
	Follows   int        `json:"follows"`
	WorkId    *uuid.UUID `json:"workId" tstype:"string | null,required"`
}

type StatVersion struct {
	Day     string    `json:"day"`
	Initial bool      `json:"initial"`
	Name    string    `json:"name"`
	Number  int       `json:"number"`
	WorkId  uuid.UUID `json:"workId"`
}
