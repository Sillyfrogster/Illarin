package block

import "github.com/google/uuid"

// Block is a group of parts a page shows together; only its parts are stored
type Block struct {
	ID         uuid.UUID
	Definition DefinitionID
	Hidden     bool
	Elements   []Element
}
