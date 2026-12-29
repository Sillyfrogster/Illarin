package style

import (
	"encoding/json"

	"github.com/google/uuid"
)

type SavedStyle struct {
	ID     uuid.UUID       `json:"id"`
	Name   string          `json:"name"`
	Style  json.RawMessage `json:"style" tstype:"{ [key: string]: unknown }"`
	ForNew bool            `json:"forNew"`
	Locked bool            `json:"locked"`
}

type SavedStyles struct {
	Slots  int          `json:"slots"`
	Styles []SavedStyle `json:"styles"`
}

// the browser picks the id
type SaveStyleRequest struct {
	ID    uuid.UUID       `json:"id"`
	Name  string          `json:"name"`
	Style json.RawMessage `json:"style" tstype:"object"`
}

type ChangeStyleRequest struct {
	Name   *string         `json:"name,omitempty"`
	Style  json.RawMessage `json:"style,omitempty" tstype:"object"`
	ForNew *bool           `json:"forNew,omitempty"`
}
