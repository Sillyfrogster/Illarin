package character

import (
	"encoding/json"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/format/keys"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
)

const (
	dialogueKey   = "mes_example"
	dialogueStart = "<START>"
)

// spacing is what a card has around one line, kept so the chats come back exactly
type spacing struct {
	Before  *string `json:"before,omitempty"`
	Between *string `json:"between,omitempty"`
	After   string  `json:"after,omitempty"`
}

// readDialogue makes a turn of every written line, the <START> above each chat included
func readDialogue(sample string) ([]part.DialogueTurn, []format.Remainder) {
	turns := make([]part.DialogueTurn, 0)
	spaces := make([]spacing, 0)
	before := ""
	for _, line := range strings.SplitAfter(sample, "\n") {
		written := strings.TrimSpace(line)
		if written == "" {
			before += line
			continue
		}
		start := strings.Index(line, written)
		lead := before + line[:start]
		before = line[start+len(written):]
		turn := part.DialogueTurn{ID: part.NewItemID(), Text: written}
		space := spacing{Before: &lead}
		if speaker, text, found := strings.Cut(written, ":"); found && speaker != "" {
			turn.Speaker, turn.Text = strings.TrimSpace(speaker), strings.TrimSpace(text)
			between := written[len(turn.Speaker) : len(written)-len(turn.Text)]
			space.Between = &between
		}
		turns = append(turns, turn)
		spaces = append(spaces, space)
	}
	rows := make([]format.Remainder, 0)
	for index, space := range spaces {
		if index == len(spaces)-1 {
			space.After = before
		}
		if *space.Before == usualLead(index, turns[index].Text) {
			space.Before = nil
		}
		if space.Between != nil && *space.Between == ": " {
			space.Between = nil
		}
		if space == (spacing{}) {
			continue
		}
		rows = append(rows, format.Remainder{
			Owner: format.OwnerItem, OwnerID: turns[index].ID,
			Namespace: dialogueKey, Payload: keys.Must(space),
		})
	}
	return turns, rows
}

func usualLead(index int, text string) string {
	switch {
	case index > 0:
		return "\n"
	case strings.EqualFold(text, dialogueStart):
		return ""
	default:
		return dialogueStart + "\n"
	}
}

func dialogueText(work format.ExportWork) string {
	content, _ := work.Content(part.RoleExampleDialogue)
	sample, _ := content.(part.DialogueSample)
	spaces := make(map[string]spacing)
	for _, row := range work.Preserved {
		if row.Owner == format.OwnerItem && row.Namespace == dialogueKey {
			var space spacing
			_ = json.Unmarshal(row.Payload, &space)
			spaces[row.OwnerID.String()] = space
		}
	}
	var written strings.Builder
	for index, turn := range sample.Turns {
		space := spaces[turn.ID.String()]
		lead, between := usualLead(index, turn.Text), ": "
		if space.Before != nil {
			lead = *space.Before
		}
		if index > 0 && !strings.Contains(lead, "\n") {
			lead = "\n" + lead
		}
		if space.Between != nil {
			between = *space.Between
		}
		written.WriteString(lead)
		if turn.Speaker != "" {
			written.WriteString(turn.Speaker + between)
		}
		written.WriteString(turn.Text)
		if index == len(sample.Turns)-1 {
			written.WriteString(space.After)
		}
	}
	return written.String()
}
