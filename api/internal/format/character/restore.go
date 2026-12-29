package character

import (
	"encoding/json"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
)

func restorePreserved(body map[string]json.RawMessage, rows []format.Remainder) {
	extensions := keys.Object(body[extensionsKey])
	for _, row := range rows {
		switch {
		case strings.HasPrefix(row.Namespace, MemberNamespace), row.Namespace == missingLooksKey:
		case row.Owner == format.OwnerWork && row.Namespace == bookKey && body[bookKey] != nil:
		case row.Owner == format.OwnerWork && row.Namespace == cardNamespace:
			keys.MergeAbsent(body, keys.Object(row.Payload))
		case row.Owner == format.OwnerWork:
			keys.MergeAbsent(extensions, map[string]json.RawMessage{row.Namespace: row.Payload})
		case row.Owner == format.OwnerElement && row.Namespace == bookKey && body[bookKey] != nil:
			written := keys.Object(body[bookKey])
			keys.MergeAbsent(written, keys.Object(row.Payload))
			body[bookKey] = keys.Must(written)
		}
	}
	if len(extensions) == 0 {
		return
	}
	keys.MergeAbsent(extensions, keys.Object(body[extensionsKey]))
	body[extensionsKey] = keys.Must(extensions)
}
