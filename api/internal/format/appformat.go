package format

import (
	"slices"
	"strings"
)

// AppFormat names the format Illarin writes for one app.
type AppFormat struct {
	ID       string `json:"id"`
	Label    string `json:"label"`
	Format   string `json:"format"`
	FileOnly bool   `json:"fileOnly,omitempty"`
	Note     string `json:"note,omitempty"`
}

// AppFormats picks the offered format that lands most of the work in each app.
func AppFormats(offered []Offered, r *Registry) []AppFormat {
	picked := make([]AppFormat, 0, len(Apps()))
	for _, app := range Apps() {
		best := -1
		for i := range offered {
			if !slices.Contains(app.Reads, offered[i].Format) {
				continue
			}
			if best < 0 || landsBetter(offered[i], offered[best], app, r) {
				best = i
			}
		}
		if best < 0 {
			continue
		}
		found := AppFormat{ID: app.ID, Label: app.Label, Format: offered[best].Format}
		if short, fileOnly := app.FileOnly[found.Format]; fileOnly {
			found.FileOnly = true
			if slices.ContainsFunc(offered[best].Roles, func(held RoleLoss) bool {
				return slices.Contains(short.Roles, held.Role)
			}) {
				found.Note = short.Note
			}
		}
		picked = append(picked, found)
	}
	return picked
}

func landsBetter(candidate, holder Offered, app App, r *Registry) bool {
	_, holderFileOnly := app.FileOnly[holder.Format]
	if _, fileOnly := app.FileOnly[candidate.Format]; fileOnly != holderFileOnly {
		return holderFileOnly
	}
	for _, comparison := range []int{
		len(holder.Losses()) + holder.Unshown() - len(candidate.Losses()) - candidate.Unshown(),
		holder.Unshown() - candidate.Unshown(),
		writableRoles(r, candidate.Format) - writableRoles(r, holder.Format),
		strings.Compare(holder.Format, candidate.Format),
	} {
		if comparison != 0 {
			return comparison > 0
		}
	}
	return false
}

// PrivatePromptFormats lists the formats the app reads that keep a work's private prompts private.
func (r *Registry) PrivatePromptFormats(app string) []string {
	formats := []string{}
	for _, known := range Apps() {
		if known.ID != app {
			continue
		}
		for _, id := range known.Reads {
			if declaration, ok := r.Declaration(id); ok && declaration.KeepsPrivatePrompts {
				formats = append(formats, id)
			}
		}
	}
	return formats
}

// OfferedIDs lists the format ids of the offered formats.
func OfferedIDs(offered []Offered) []string {
	ids := make([]string, len(offered))
	for i, one := range offered {
		ids[i] = one.Format
	}
	return ids
}
