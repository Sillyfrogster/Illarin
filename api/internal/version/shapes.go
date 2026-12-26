package version

import "github.com/Sillyfrogster/Illarin/api/internal/page"

type WorkVersionNotesRequest struct {
	Notes   *string `json:"notes,omitempty"`
	Summary string  `json:"summary"`
}

type WorkVersionWithdrawalRequest struct {
	Explanation string `json:"explanation"`
}

type RecordedVersionList struct {
	Items []page.RecordedVersion `json:"items"`
}
