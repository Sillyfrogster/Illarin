package page

import (
	"encoding/json"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/support"
	"github.com/google/uuid"
)

func (e WorkVisibilityRequestVisibility) Valid() bool {
	switch e {
	case WorkVisibilityRequestVisibilityListed:
		return true
	case WorkVisibilityRequestVisibilityUnlisted:
		return true
	default:
		return false
	}
}

type AppName struct {
	Id    string `json:"id"`
	Label string `json:"label"`
}

type AppFormat struct {
	FileOnly bool   `json:"fileOnly,omitempty"`
	Format   string `json:"format"`
	Id       string `json:"id"`
	Label    string `json:"label"`
	Note     string `json:"note,omitempty"`
}

type WorkDetail struct {
	AppFormats            []AppFormat              `json:"appFormats"`
	Blurb                 string                   `json:"blurb"`
	CreatedAt             time.Time                `json:"createdAt"`
	Creator               string                   `json:"creator"`
	Visibility            WorkDetailVisibility     `json:"visibility"`
	Downloads             []DownloadFormat         `json:"downloads"`
	Look                  json.RawMessage          `json:"look" tstype:"{ [key: string]: unknown }"`
	ExtensionDependencies []ExtensionDependency    `json:"extensionDependencies"`
	Id                    uuid.UUID                `json:"id"`
	Identifier            *string                  `json:"identifier,omitempty"`
	InstalledAppVersions  []string                 `json:"installedAppVersions"`
	IsNsfw                *bool                    `json:"isNsfw" tstype:"boolean | null,required"`
	AdultByStaff          bool                     `json:"adultByStaff,omitempty"`
	IsOwner               bool                     `json:"isOwner"`
	Type                  WorkDetailType           `json:"type"`
	LatestVersion         *RecordedVersion         `json:"latestVersion,omitempty"`
	Lifecycle             WorkDetailLifecycle      `json:"lifecycle"`
	HasPrivatePrompts     bool                     `json:"hasPrivatePrompts"`
	Media                 []WorkImage              `json:"media"`
	DisplayCover          *DisplayCover            `json:"displayCover,omitempty"`
	Photos                []ThemePhoto             `json:"photos,omitempty"`
	Name                  string                   `json:"name"`
	Original              *OriginalUpload          `json:"original" tstype:"OriginalUpload | null,required"`
	Parts                 map[string]part.WorkPart `json:"parts"`
	// MissingParts is what the owner can still add
	MissingParts          *[]string                `json:"missingParts,omitempty"`
	Preview               *string                  `json:"preview" tstype:"string | null,required"`
	Readiness             *[]ReadinessItem         `json:"readiness,omitempty"`
	ReaderApp             *string                  `json:"readerApp" tstype:"string | null,required"`
	PreservedPrompts      *int                     `json:"preservedPrompts,omitempty"`
	Tags                  []WorkTag                `json:"tags"`
	UnpublishedChanges    *UnpublishedChanges      `json:"unpublishedChanges,omitempty"`
	NSFWPreference        WorkDetailNSFWPreference `json:"nsfwPreference"`
	Follow                *notify.WorkFollow       `json:"follow,omitempty"`
	Takedown              *WorkTakedown            `json:"takedown,omitempty"`
	DraftedChangesVersion *int64                   `json:"draftedChangesVersion,omitempty"`
	ViewCount             *int                     `json:"viewCount,omitempty"`
	DownloadCount         int                      `json:"downloadCount"`
	SendCount             int                      `json:"sendCount"`
	FollowerCount         *int                     `json:"followerCount,omitempty"`
}

// UnpublishedChanges says whether the work itself waits for Publish, or only its page
type UnpublishedChanges string

const (
	UnpublishedChangesPage UnpublishedChanges = "page"
	UnpublishedChangesWork UnpublishedChanges = "work"
)

type WorkDetailVisibility string

const (
	WorkDetailVisibilityListed   WorkDetailVisibility = "listed"
	WorkDetailVisibilityUnlisted WorkDetailVisibility = "unlisted"
)

type WorkDetailType string

const (
	WorkDetailTypeCharacter WorkDetailType = "character"
	WorkDetailTypeExtension WorkDetailType = "extension"
	WorkDetailTypeLorebook  WorkDetailType = "lorebook"
	WorkDetailTypePack      WorkDetailType = "pack"
	WorkDetailTypePreset    WorkDetailType = "preset"
	WorkDetailTypeTheme     WorkDetailType = "theme"
)

type WorkDetailLifecycle string

const (
	WorkDetailLifecycleDraft     WorkDetailLifecycle = "draft"
	WorkDetailLifecyclePublished WorkDetailLifecycle = "published"
)

type WorkDetailNSFWPreference string

const (
	WorkDetailNSFWPreferenceBlurred WorkDetailNSFWPreference = "blurred"
	WorkDetailNSFWPreferenceHidden  WorkDetailNSFWPreference = "hidden"
	WorkDetailNSFWPreferenceShown   WorkDetailNSFWPreference = "shown"
)

type WorkVisibilityRequest struct {
	Visibility WorkVisibilityRequestVisibility `json:"visibility"`
}

type WorkVisibilityRequestVisibility string

const (
	WorkVisibilityRequestVisibilityListed   WorkVisibilityRequestVisibility = "listed"
	WorkVisibilityRequestVisibilityUnlisted WorkVisibilityRequestVisibility = "unlisted"
)

type WorkImage struct {
	Bytes     int           `json:"bytes"`
	DetailUrl string        `json:"detailUrl"`
	Height    int           `json:"height"`
	Id        uuid.UUID     `json:"id"`
	IsCover   bool          `json:"isCover"`
	MediumUrl string        `json:"mediumUrl"`
	Role      WorkImageRole `json:"role"`
	ThumbUrl  string        `json:"thumbUrl"`
	Width     int           `json:"width"`
}

// Paused stays unset for everyone but the owner
type DisplayCover struct {
	DetailUrl string `json:"detailUrl"`
	MediumUrl string `json:"mediumUrl"`
	ThumbUrl  string `json:"thumbUrl"`
	MovingUrl string `json:"movingUrl,omitempty"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
	Paused    bool   `json:"paused,omitempty"`
}

type ThemePhoto struct {
	Screen    string `json:"screen"`
	Device    string `json:"device" tstype:"'desktop' | 'phone'"`
	Mode      string `json:"mode" tstype:"'dark' | 'light'"`
	FullUrl   string `json:"fullUrl"`
	MediumUrl string `json:"mediumUrl"`
	SmallUrl  string `json:"smallUrl"`
	Width     int    `json:"width"`
	Height    int    `json:"height"`
}

type WorkImageRole string

const (
	WorkImageRoleAvatar           WorkImageRole = "avatar"
	WorkImageRoleAvatarAlt        WorkImageRole = "avatar_alt"
	WorkImageRoleExpression       WorkImageRole = "expression"
	WorkImageRoleGallery          WorkImageRole = "gallery"
	WorkImageRoleNotes            WorkImageRole = "notes"
	WorkImageRolePackItem         WorkImageRole = "pack_item"
	WorkImageRolePerspectiveLayer WorkImageRole = "perspective_layer"
)

type BrowseTypeCount struct {
	Value string `json:"value"`
	Count int    `json:"count"`
}

type WorkList struct {
	App            *string                `json:"app" tstype:"string | null,required"`
	EmptyState     *WorkListEmptyState    `json:"emptyState" tstype:"WorkListEmptyState | null,required"`
	Items          []BrowseWork           `json:"items"`
	NextCursor     *BrowseCursor          `json:"nextCursor,omitempty"`
	Apps           []AppName              `json:"apps"`
	Types          []BrowseTypeCount      `json:"types"`
	Tags           []WorkTagCount         `json:"tags"`
	AllTypes       int                    `json:"allTypes"`
	Suppressed     int                    `json:"suppressed"`
	Total          int                    `json:"total"`
	NSFWPreference WorkListNSFWPreference `json:"nsfwPreference"`
}

type WorkListEmptyState string

const (
	WorkListEmptyStateNothingPublished WorkListEmptyState = "nothing_published"
	WorkListEmptyStateLessThannil      WorkListEmptyState = "<nil>"
	WorkListEmptyStateNoMatches        WorkListEmptyState = "no_matches"
	WorkListEmptyStateSuppressed       WorkListEmptyState = "suppressed"
)

type WorkListNSFWPreference string

const (
	WorkListNSFWPreferenceBlurred WorkListNSFWPreference = "blurred"
	WorkListNSFWPreferenceHidden  WorkListNSFWPreference = "hidden"
	WorkListNSFWPreferenceShown   WorkListNSFWPreference = "shown"
)

type WorkTag struct {
	Label string `json:"label"`
	Value string `json:"value"`
}

type WorkTagCount struct {
	Value string `json:"value"`
	Count int    `json:"count"`
}

type SuggestedCreator struct {
	Handle      string `json:"handle"`
	DisplayName string `json:"displayName"`
	AvatarUrl   string `json:"avatarUrl,omitempty"`
	Works       int    `json:"works"`
}

type SearchSuggestions struct {
	Works    []BrowseWork       `json:"works"`
	Creators []SuggestedCreator `json:"creators"`
	Tags     []WorkTagCount     `json:"tags"`
}

// TakedownStep says whether the creator can still ask staff for another look
type TakedownStep string

const (
	TakedownOpen  TakedownStep = "open"
	TakedownAsked TakedownStep = "asked"
	TakedownFinal TakedownStep = "final"
)

func StepOf(asked, final bool) TakedownStep {
	switch {
	case final:
		return TakedownFinal
	case asked:
		return TakedownAsked
	default:
		return TakedownOpen
	}
}

type WorkTakedown struct {
	At     time.Time    `json:"at"`
	Reason string       `json:"reason"`
	Step   TakedownStep `json:"step,omitempty"`
}

type BrowseWork struct {
	Apps          []string              `json:"apps"`
	Cover         *BrowseCover          `json:"cover" tstype:"BrowseCover | null,required"`
	Photos        []ThemePhoto          `json:"photos,omitempty"`
	Blurb         string                `json:"blurb"`
	Creator       string                `json:"creator"`
	CreatorStyle  support.NameStyle     `json:"creatorStyle,omitempty"`
	Id            uuid.UUID             `json:"id"`
	IsNsfw        *bool                 `json:"isNsfw" tstype:"boolean | null,required"`
	Type          BrowseWorkType        `json:"type"`
	Name          string                `json:"name"`
	OwnerState    *BrowseWorkOwnerState `json:"ownerState,omitempty"`
	Tags          []WorkTag             `json:"tags"`
	Takedown      *WorkTakedown         `json:"takedown,omitempty"`
	DownloadCount int                   `json:"downloadCount"`
}

type BrowseWorkType string

const (
	BrowseWorkTypeCharacter BrowseWorkType = "character"
	BrowseWorkTypeExtension BrowseWorkType = "extension"
	BrowseWorkTypeLorebook  BrowseWorkType = "lorebook"
	BrowseWorkTypePack      BrowseWorkType = "pack"
	BrowseWorkTypePreset    BrowseWorkType = "preset"
	BrowseWorkTypeTheme     BrowseWorkType = "theme"
)

type BrowseWorkOwnerState string

const (
	BrowseWorkOwnerStateDraft     BrowseWorkOwnerState = "draft"
	BrowseWorkOwnerStateUnlisted  BrowseWorkOwnerState = "unlisted"
	BrowseWorkOwnerStateTakenDown BrowseWorkOwnerState = "taken_down"
)

type BrowseCover struct {
	Height    int       `json:"height"`
	Url       string    `json:"url"`
	Own       *OwnCover `json:"own,omitempty"`
	MovingUrl string    `json:"movingUrl,omitempty"`
	Width     int       `json:"width"`
}

type OwnCover struct {
	Height int    `json:"height"`
	Url    string `json:"url"`
	Width  int    `json:"width"`
}

type BrowseCursor struct {
	Before      time.Time `json:"before"`
	BeforeId    uuid.UUID `json:"beforeId"`
	BeforeCount int       `json:"beforeCount"`
	RankedOn    *string   `json:"rankedOn,omitempty"`
}

type AppList struct {
	Apps []AppName `json:"apps"`
}

type DeletedWork struct {
	DeletedAt        time.Time       `json:"deletedAt"`
	Id               uuid.UUID       `json:"id"`
	Type             DeletedWorkType `json:"type"`
	Name             string          `json:"name"`
	RecoverableUntil time.Time       `json:"recoverableUntil"`
}

type DeletedWorkType string

const (
	DeletedWorkTypeCharacter DeletedWorkType = "character"
	DeletedWorkTypeExtension DeletedWorkType = "extension"
	DeletedWorkTypeLorebook  DeletedWorkType = "lorebook"
	DeletedWorkTypePack      DeletedWorkType = "pack"
	DeletedWorkTypePreset    DeletedWorkType = "preset"
	DeletedWorkTypeTheme     DeletedWorkType = "theme"
)

type DeletedWorkList struct {
	Items []DeletedWork `json:"items"`
}

// LimitBytes is missing where accounts have no limit
type AccountStorage struct {
	UsedBytes  int64         `json:"usedBytes"`
	LimitBytes *int64        `json:"limitBytes,omitempty"`
	Works      []StorageWork `json:"works"`
}

type StorageWork struct {
	Id               uuid.UUID      `json:"id"`
	Name             string         `json:"name"`
	Type             BrowseWorkType `json:"type"`
	Cover            *StorageCover  `json:"cover,omitempty"`
	Bytes            int64          `json:"bytes"`
	Pictures         int            `json:"pictures"`
	Files            int            `json:"files"`
	RecoverableUntil *time.Time     `json:"recoverableUntil,omitempty"`
}

type StorageCover struct {
	Url      string `json:"url"`
	ThumbUrl string `json:"thumbUrl"`
	Width    int    `json:"width"`
	Height   int    `json:"height"`
}

type DependencyWork struct {
	Creator string    `json:"creator"`
	Id      uuid.UUID `json:"id"`
	Name    string    `json:"name"`
}

type DownloadRoleVerdict struct {
	Label   string                     `json:"label"`
	Reason  *string                    `json:"reason,omitempty"`
	Role    string                     `json:"role"`
	Sample  DownloadSample             `json:"sample"`
	Unshown bool                       `json:"unshown,omitempty"`
	Verdict DownloadRoleVerdictVerdict `json:"verdict"`
}

type DownloadRoleVerdictVerdict string

const (
	DownloadRoleVerdictVerdictCarried DownloadRoleVerdictVerdict = "carried"
	DownloadRoleVerdictVerdictDropped DownloadRoleVerdictVerdict = "dropped"
	DownloadRoleVerdictVerdictReduced DownloadRoleVerdictVerdict = "reduced"
)

type DownloadSample struct {
	Count  int          `json:"count"`
	Images *[]uuid.UUID `json:"images,omitempty"`
	Texts  *[]string    `json:"texts,omitempty"`
}

type DownloadFormat struct {
	Format      string                `json:"format"`
	Label       string                `json:"label"`
	Recommended bool                  `json:"recommended"`
	Roles       []DownloadRoleVerdict `json:"roles"`
}

type ExtensionDependency struct {
	Works []DependencyWork `json:"works"`
	Name  string           `json:"name"`
}

type OriginalUpload struct {
	ArrivedAt time.Time `json:"arrivedAt"`
	Label     string    `json:"label"`
	MediaType string    `json:"mediaType"`
}

type ListWorksParams struct {
	Id          *[]string            `json:"id,omitempty"`
	Type        *ListWorksParamsType `json:"type,omitempty"`
	App         *string              `json:"app,omitempty"`
	Creator     *string              `json:"creator,omitempty"`
	Q           *string              `json:"q,omitempty"`
	Tag         *[]string            `json:"tag,omitempty"`
	Nsfw        *ListWorksParamsNsfw `json:"nsfw,omitempty"`
	Sort        *ListWorksParamsSort `json:"sort,omitempty"`
	Limit       *int                 `json:"limit,omitempty"`
	Before      *time.Time           `json:"before,omitempty"`
	BeforeId    *uuid.UUID           `json:"beforeId,omitempty"`
	BeforeCount *int                 `json:"beforeCount,omitempty"`
	RankedOn    *time.Time           `json:"rankedOn,omitempty"`
}

type SuggestParams struct {
	Q    *string            `json:"q,omitempty"`
	Nsfw *SuggestParamsNsfw `json:"nsfw,omitempty"`
}

type SuggestParamsNsfw string

const (
	SuggestParamsNsfwBlurred SuggestParamsNsfw = "blurred"
	SuggestParamsNsfwHidden  SuggestParamsNsfw = "hidden"
	SuggestParamsNsfwShown   SuggestParamsNsfw = "shown"
)

type GetWorkParams struct {
	DraftedChanges *bool              `json:"draftedChanges,omitempty"`
	Nsfw           *GetWorkParamsNsfw `json:"nsfw,omitempty"`
}

type ListWorksParamsType string

const (
	ListWorksParamsTypeCharacter ListWorksParamsType = "character"
	ListWorksParamsTypeExtension ListWorksParamsType = "extension"
	ListWorksParamsTypeLorebook  ListWorksParamsType = "lorebook"
	ListWorksParamsTypePack      ListWorksParamsType = "pack"
	ListWorksParamsTypePreset    ListWorksParamsType = "preset"
	ListWorksParamsTypeTheme     ListWorksParamsType = "theme"
)

type ListWorksParamsSort string

const (
	ListWorksParamsSortRecent    ListWorksParamsSort = "recent"
	ListWorksParamsSortDownloads ListWorksParamsSort = "downloads"
	ListWorksParamsSortToday     ListWorksParamsSort = "today"
	ListWorksParamsSortMatch     ListWorksParamsSort = "match"
)

type ListWorksParamsNsfw string

const (
	ListWorksParamsNsfwBlurred ListWorksParamsNsfw = "blurred"
	ListWorksParamsNsfwHidden  ListWorksParamsNsfw = "hidden"
	ListWorksParamsNsfwShown   ListWorksParamsNsfw = "shown"
)

type GetWorkParamsNsfw string

const (
	GetWorkParamsNsfwBlurred GetWorkParamsNsfw = "blurred"
	GetWorkParamsNsfwHidden  GetWorkParamsNsfw = "hidden"
	GetWorkParamsNsfwShown   GetWorkParamsNsfw = "shown"
)

type WorkDetailsRequest struct {
	Blurb  string          `json:"blurb"`
	IsNsfw *bool           `json:"isNsfw" tstype:"boolean | null,required"`
	Look   json.RawMessage `json:"look,omitempty" tstype:"object"`
	Name   string          `json:"name"`
	Tags   []string        `json:"tags,omitempty"`
}

type PublishWorkRequest struct {
	Visibility *WorkVisibilityRequestVisibility `json:"visibility,omitempty"`
}

type PublishRefusal struct {
	Code      *PublishRefusalCode `json:"code,omitempty"`
	Error     string              `json:"error"`
	Readiness *[]ReadinessItem    `json:"readiness,omitempty"`
}

type PublishRefusalCode string

const (
	PublishRefusalCodeAlreadyPublished PublishRefusalCode = "already_published"
	PublishRefusalCodeNoChanges        PublishRefusalCode = "no_changes"
	PublishRefusalCodeNotReady         PublishRefusalCode = "not_ready"
)

type ReadinessItem struct {
	Detail string `json:"detail"`
	Id     string `json:"id"`
	Label  string `json:"label"`
	Met    bool   `json:"met"`
}

type CandidateConflict struct {
	Code           CandidateConflictCode `json:"code"`
	CurrentVersion *int64                `json:"currentVersion,omitempty"`
	Error          string                `json:"error"`
}

type CandidateConflictCode string

const (
	CandidateConflictCodeWorkFrozen             CandidateConflictCode = "work_frozen"
	CandidateConflictCodeDraftedChangesConflict CandidateConflictCode = "drafted_changes_conflict"
)

type RecordedVersion struct {
	// Downloads counts files handed to readers and their apps, and only the owner gets it
	Downloads             *int       `json:"downloads,omitempty"`
	Id                    uuid.UUID  `json:"id"`
	Initial               bool       `json:"initial"`
	Notes                 string     `json:"notes"`
	NotesEditedAt         *time.Time `json:"notesEditedAt,omitempty"`
	Number                int        `json:"number"`
	RecordedAt            time.Time  `json:"recordedAt"`
	Summary               string     `json:"summary"`
	VersionLabel          string     `json:"versionLabel"`
	WithdrawalExplanation *string    `json:"withdrawalExplanation,omitempty"`
	WithdrawnAt           *time.Time `json:"withdrawnAt,omitempty"`
}

type PreservedData struct {
	Bytes   int               `json:"bytes"`
	Label   string            `json:"label"`
	Name    string            `json:"name"`
	Picture *PreservedPicture `json:"picture,omitempty"`
	Texts   []LooseText       `json:"texts,omitempty"`
}

type LooseText struct {
	Label string `json:"label"`
	Name  string `json:"name,omitempty"`
	Role  string `json:"role"`
	Text  string `json:"text"`
}

type PreservedPicture struct {
	Digest  string     `json:"digest"`
	Height  int        `json:"height,omitempty"`
	MediaId *uuid.UUID `json:"mediaId,omitempty"`
	Width   int        `json:"width,omitempty"`
}

// SavePartRequest leaves content out to add an empty part the work does not have yet
type SavePartRequest struct {
	Content           json.RawMessage `json:"content,omitempty" tstype:"ProseContent | TextSetContent | FieldListContent | DialogueSampleContent | ImageSetContent | LinkListContent | EntryTableContent | PromptListContent | VariableSchemaContent | SettingGroupContent | ScriptListContent | ColorSetContent | StylesheetSetContent | RecordListContent"`
	MakePromptsPublic *bool           `json:"makePromptsPublic,omitempty"`
}

type PromptsMadePublicRefusal struct {
	Code    PromptsMadePublicRefusalCode `json:"code" tstype:"'prompts_made_public',required"`
	Error   string                       `json:"error"`
	Prompts []string                     `json:"prompts"`
}

type PromptsMadePublicRefusalCode string

const (
	PromptsMadePublicRefusalCodePromptsMadePublic PromptsMadePublicRefusalCode = "prompts_made_public"
)
