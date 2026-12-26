package edit

import "github.com/Sillyfrogster/Illarin/api/internal/api"

// The field name a save took before the rename, kept for sixty days
var savePartAliases = map[string]string{"makePromptsPublic": "exposeProtected"}

func (r *SavePartRequest) UnmarshalJSON(data []byte) error {
	type plain SavePartRequest
	return api.UnmarshalAliased(data, (*plain)(r), savePartAliases)
}
