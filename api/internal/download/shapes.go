package download

import (
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

type DownloadExportParams struct {
	Images  *string    `json:"images,omitempty"`
	Version *int       `json:"version,omitempty"`
	Look    *uuid.UUID `json:"look,omitempty"`
}

type RecordedVersionDownloads struct {
	AppFormats        []page.AppFormat             `json:"appFormats"`
	Parts             map[string]part.WorkPart     `json:"parts"`
	Downloads         []page.DownloadFormat        `json:"downloads"`
	Type              RecordedVersionDownloadsType `json:"type"`
	HasPrivatePrompts bool                         `json:"hasPrivatePrompts"`
	Media             []page.WorkImage             `json:"media"`
	Version           page.RecordedVersion         `json:"version"`
}

type RecordedVersionDownloadsType string

const (
	RecordedVersionDownloadsTypeCharacter RecordedVersionDownloadsType = "character"
	RecordedVersionDownloadsTypeExtension RecordedVersionDownloadsType = "extension"
	RecordedVersionDownloadsTypeLorebook  RecordedVersionDownloadsType = "lorebook"
	RecordedVersionDownloadsTypePack      RecordedVersionDownloadsType = "pack"
	RecordedVersionDownloadsTypePreset    RecordedVersionDownloadsType = "preset"
	RecordedVersionDownloadsTypeTheme     RecordedVersionDownloadsType = "theme"
)

type GetRecordedVersionDownloadsParams struct {
	Nsfw *GetRecordedVersionDownloadsParamsNsfw `json:"nsfw,omitempty"`
}

type GetRecordedVersionDownloadsParamsNsfw string

const (
	GetRecordedVersionDownloadsParamsNsfwBlurred GetRecordedVersionDownloadsParamsNsfw = "blurred"
	GetRecordedVersionDownloadsParamsNsfwHidden  GetRecordedVersionDownloadsParamsNsfw = "hidden"
	GetRecordedVersionDownloadsParamsNsfwShown   GetRecordedVersionDownloadsParamsNsfw = "shown"
)
