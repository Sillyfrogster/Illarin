package staff

import (
	"context"
	"fmt"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var harmful = []ReportReason{ReasonMinors, ReasonPerson, ReasonHarmful, ReasonHarassment}

var reasonNames = map[ReportReason]string{
	ReasonMinors: "Sexual content involving minors", ReasonPerson: "Private details about a real person",
	ReasonHarmful: "Harms people's devices or data", ReasonHarassment: "Harassment or hate",
	ReasonStolen: "Someone else's work", ReasonImpersonation: "Pretends to be someone else",
	ReasonAdult: "Adult content not marked as adult", ReasonSpam: "Spam or a scam", ReasonOther: "Something else",
}

// tellStaff leaves out who is reported when that is someone on staff, since only admins may know
func tellStaff(ctx context.Context, tx pgx.Tx, id uuid.UUID, what, line string) error {
	var about string
	var role api.Role
	if err := tx.QueryRow(ctx, `
		select coalesce(work.name, '@' || person.username, 'a deleted account'), coalesce(person.role, 'user') from cases one
		  left join staff_subjects work on work.id = coalesce(one.work_id, one.setup_id)
		  left join users person on person.id = one.account_id
		 where one.id = $1
	`, id).Scan(&about, &role); err != nil {
		return fmt.Errorf("read what an alert is about: %w", err)
	}
	if role != api.RoleUser {
		about, line = "someone on staff", "Only admins can open it."
	}
	return alert.Queue(ctx, tx, alert.Alert{
		Kind: alert.Reports, Key: what + " " + id.String(), Title: what + ": " + about, Line: line,
		Path: "/staff/reports?open=" + id.String(),
	})
}

func tellReported(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason ReportReason) error {
	what := "New report"
	if slices.Contains(harmful, reason) {
		what = "Urgent report"
	}
	return tellStaff(ctx, tx, id, what, reasonNames[reason]+".")
}
