package format

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/google/uuid"
)

type App struct {
	ID    string
	Label string
	// Namespace is the reverse domain the app puts before the capabilities it declares.
	Namespace string
	Reads     []string
}

func Apps() []App {
	return []App{
		{ID: "sillytavern", Label: "SillyTavern", Namespace: "app.sillytavern", Reads: []string{
			"chara_card_v2", "chara_card_v3", "charx",
			"lorebook_sillytavern", "preset_sillytavern", "theme_sillytavern",
			"extension_sillytavern",
		}},
		{ID: "risu", Label: "RisuAI", Namespace: "net.risuai", Reads: []string{
			"chara_card_v2", "chara_card_v3", "charx", "lorebook_sillytavern",
		}},
		{ID: "lumiverse", Label: "Lumiverse", Namespace: "chat.lumiverse", Reads: []string{
			"chara_card_v2", "chara_card_v3", "charx",
			"lorebook", "lorebook_sillytavern", "lorebook_lumiverse", "preset_lumiverse", "theme_lumiverse", "pack_lumiverse",
			"extension_spindle",
		}},
	}
}

// NamedApps lists the apps with a file type of their own, the only ones the site offers as a choice
func NamedApps() []App {
	return slices.DeleteFunc(Apps(), func(app App) bool {
		return !slices.ContainsFunc(app.Reads, func(id string) bool { return reach(id) == 1 })
	})
}

// AppLabel names the app with the given id, or gives the id back for an app Illarin no longer knows
func AppLabel(id string) string {
	for _, app := range Apps() {
		if app.ID == id {
			return app.Label
		}
	}
	return id
}

func KnownApp(id string) bool {
	return slices.ContainsFunc(NamedApps(), func(app App) bool { return app.ID == id })
}

// AppsReading lists the ids of the apps that read at least one of these formats
func AppsReading(formats []string) []string {
	ids := []string{}
	for _, app := range Apps() {
		if slices.ContainsFunc(formats, func(id string) bool { return slices.Contains(app.Reads, id) }) {
			ids = append(ids, app.ID)
		}
	}
	return ids
}

// TypesRead lists the types of the formats an app reads, sorted
func (r *Registry) TypesRead(app App) []string {
	types := []string{}
	for _, id := range app.Reads {
		if declaration, ok := r.Declaration(id); ok && !slices.Contains(types, declaration.Type) {
			types = append(types, declaration.Type)
		}
	}
	slices.Sort(types)
	return types
}

func reach(formatID string) int {
	count := 0
	for _, app := range Apps() {
		if slices.Contains(app.Reads, formatID) {
			count++
		}
	}
	return count
}

type Verdict string

const (
	Carried Verdict = "carried"
	Reduced Verdict = "reduced"
	Dropped Verdict = "dropped"
)

type RoleLoss struct {
	Role        part.Role   `json:"role"`
	Label       string      `json:"label"`
	Verdict     Verdict     `json:"verdict"`
	Reason      string      `json:"reason,omitempty"`
	Destination string      `json:"destination,omitempty"`
	ShownBy     []string    `json:"shownBy,omitempty"`
	Sample      part.Sample `json:"sample"`
}

// reaches says whether what this role wrote arrives in the named app.
func (l RoleLoss) reaches(app string) bool {
	if l.Lossy() {
		return false
	}
	return l.Destination == "" || slices.Contains(l.ShownBy, app)
}

func (l RoleLoss) Lossy() bool { return l.Verdict != Carried }

// Offered is one format a work can be downloaded or sent in, with what that format leaves out
type Offered struct {
	Format      string     `json:"format"`
	Label       string     `json:"label"`
	Recommended bool       `json:"recommended"`
	Roles       []RoleLoss `json:"roles"`
}

func (t Offered) Losses() []RoleLoss {
	losses := make([]RoleLoss, 0, len(t.Roles))
	for _, role := range t.Roles {
		if role.Lossy() {
			losses = append(losses, role)
		}
	}
	return losses
}

// LossesFor counts what this format leaves out of the named app.
func (t Offered) LossesFor(app string) int {
	lost := 0
	for _, role := range t.Roles {
		if !role.reaches(app) {
			lost++
		}
	}
	return lost
}

// Notes counts the roles this format carries somewhere only some apps read.
func (t Offered) Notes() int {
	notes := 0
	for _, role := range t.Roles {
		if !role.Lossy() && role.Destination != "" {
			notes++
		}
	}
	return notes
}

type CapabilitySubject struct {
	Type           string
	OriginalFormat string
	Parts          []part.Part
	Preserved      []Remainder
}

func (s CapabilitySubject) originalFormat() string {
	if s.OriginalFormat == "" {
		return OriginalFormatIllarin
	}
	return s.OriginalFormat
}

func (r *Registry) WritesType(workType string) bool {
	for _, module := range r.modules {
		declaration := module.Declaration()
		if declaration.Direction.Write && declaration.Type == workType {
			return true
		}
	}
	return false
}

func (r *Registry) OfferedFormats(subject CapabilitySubject) []Offered {
	ids := make([]string, 0, len(r.modules))
	for id := range r.modules {
		ids = append(ids, id)
	}
	slices.Sort(ids)

	offered := make([]Offered, 0, len(ids))
	for _, id := range ids {
		declaration := r.modules[id].Declaration()
		if !declaration.Direction.Write || declaration.Type != subject.Type {
			continue
		}
		if !slices.Contains(declaration.TestedOriginalFormats, subject.originalFormat()) {
			continue
		}
		roles, survives := lossReport(declaration, subject)
		if !survives {
			continue
		}
		offered = append(offered, Offered{
			Format: declaration.ID, Label: declaration.Label, Roles: roles,
		})
	}
	recommend(offered, r)
	return offered
}

func lossReport(declaration Declaration, subject CapabilitySubject) ([]RoleLoss, bool) {
	if declaration.KeepsUpload {
		return []RoleLoss{}, true
	}
	required := part.RequiredRoles(subject.Type)
	report := make([]RoleLoss, 0, len(part.Roles()))
	for _, role := range part.Roles() {
		written := writtenContent(subject.Parts, role)
		if len(written) == 0 {
			continue
		}
		support := declaration.Roles[role].Write
		loss := RoleLoss{
			Role: role, Label: role.Label(), Verdict: Carried,
			Destination: support.Destination, ShownBy: support.ShownBy,
			Sample: part.TakeSample(written),
		}
		switch {
		case support.Grade == SupportNone || matchesAny(support.DropWhen, written):
			loss.Verdict = Dropped
			loss.Destination = ""
			loss.ShownBy = nil
		case support.Grade == SupportPartial && matchesAny(support.Condition, written):
			loss.Verdict = Reduced
			loss.Reason = support.Condition.Description
		}
		if loss.Verdict == Dropped && slices.Contains(required, role) {
			return nil, false
		}
		report = append(report, loss)
	}
	if declaration.KeptLosses != nil {
		for _, lost := range declaration.KeptLosses(subject.keptInUse()) {
			report = append(report, RoleLoss{
				Role: part.Role(lost.ID), Label: lost.Label, Verdict: Dropped,
				Sample: part.Sample{Count: lost.Count},
			})
		}
	}
	return report, true
}

// keptInUse skips removed items, whose kept data stays until the work is published
func (s CapabilitySubject) keptInUse() []Remainder {
	held := make(map[uuid.UUID]bool)
	for _, element := range s.Parts {
		for _, id := range part.ItemIDs(element.Content) {
			held[id] = true
		}
	}
	return slices.DeleteFunc(slices.Clone(s.Preserved), func(row Remainder) bool {
		return row.Owner == OwnerItem && !held[row.OwnerID]
	})
}

func writtenContent(parts []part.Part, role part.Role) []part.Content {
	written := make([]part.Content, 0, 1)
	for _, element := range parts {
		if element.Role != role || element.Content == nil || element.Content.Empty() {
			continue
		}
		written = append(written, element.Content)
	}
	return written
}

func matchesAny(condition *ContentCondition, written []part.Content) bool {
	if condition == nil || condition.Matches == nil {
		return false
	}
	for _, content := range written {
		if condition.Matches(content) {
			return true
		}
	}
	return false
}

func recommend(offered []Offered, r *Registry) {
	best := -1
	for i := range offered {
		if best < 0 || outranks(offered[i], offered[best], r) {
			best = i
		}
	}
	if best >= 0 {
		offered[best].Recommended = true
	}
}

func outranks(candidate, holder Offered, r *Registry) bool {
	for _, comparison := range []int{
		reach(candidate.Format) - reach(holder.Format),
		len(holder.Losses()) - len(candidate.Losses()),
		holder.Notes() - candidate.Notes(),
		writableRoles(r, candidate.Format) - writableRoles(r, holder.Format),
		strings.Compare(holder.Format, candidate.Format),
	} {
		if comparison != 0 {
			return comparison > 0
		}
	}
	return false
}

func writableRoles(r *Registry, formatID string) int {
	declaration, ok := r.Declaration(formatID)
	if !ok {
		return 0
	}
	count := 0
	for _, support := range declaration.Roles {
		if support.Write.Grade != SupportNone {
			count++
		}
	}
	return count
}

func (r *Registry) CapabilityStamp() string {
	ids := make([]string, 0, len(r.modules))
	for id := range r.modules {
		ids = append(ids, id)
	}
	slices.Sort(ids)

	digest := sha256.New()
	for _, app := range Apps() {
		fmt.Fprintf(digest, "app\x00%s\x00%s\n", app.ID, strings.Join(app.Reads, ","))
	}
	for _, id := range ids {
		declaration := r.modules[id].Declaration()
		if !declaration.Direction.Write {
			continue
		}
		fmt.Fprintf(digest, "module\x00%s\x00%s\x00%s\x00%s\n",
			declaration.ID, declaration.Type, declaration.Label,
			strings.Join(declaration.TestedOriginalFormats, ","))
		for _, role := range part.Roles() {
			support := declaration.Roles[role].Write
			condition := ""
			if support.Condition != nil {
				condition = support.Condition.Description
			}
			fmt.Fprintf(digest, "role\x00%s\x00%s\x00%s\x00%s\x00%s\n",
				role, support.Grade, condition, support.Destination,
				strings.Join(support.ShownBy, ","))
		}
	}
	return hex.EncodeToString(digest.Sum(nil))[:16]
}
