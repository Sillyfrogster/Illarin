package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	noteLimit         = 1000
	addressLimit      = 500
	reportHourlyLimit = 20
)

var (
	ErrTooManyReports  = errors.New("the account sent too many reports this hour")
	ErrOwnReport       = errors.New("nobody can report themselves")
	ErrCannotAsk       = errors.New("the creator cannot ask about this takedown")
	ErrPublishFirst    = errors.New("the work has unpublished changes")
	ErrNothingReported = errors.New("nothing to report at that address")

	profileReasons = []ReportReason{
		ReasonMinors, ReasonPerson, ReasonHarassment, ReasonStolen, ReasonImpersonation, ReasonSpam, ReasonOther,
	}
	workReasons = []ReportReason{
		ReasonMinors, ReasonPerson, ReasonHarmful, ReasonHarassment, ReasonStolen, ReasonAdult, ReasonSpam, ReasonOther,
	}
)

type fieldError struct{ field, message string }

func (e fieldError) Error() string { return e.message }

func cleanNote(raw string) (string, error) {
	note := strings.TrimSpace(strings.ReplaceAll(raw, "\r\n", "\n"))
	if strings.ContainsFunc(note, func(char rune) bool { return char != '\n' && unicode.IsControl(char) }) {
		return "", fieldError{"note", "Use plain text without control characters."}
	}
	if utf8.RuneCountInString(note) > noteLimit {
		return "", fieldError{"note", fmt.Sprintf("Keep this to %d characters or fewer.", noteLimit)}
	}
	return note, nil
}

func cleanReport(sent ReportRequest, reasons []ReportReason) (ReportRequest, error) {
	if !slices.Contains(reasons, sent.Reason) {
		return sent, fieldError{"reason", "Choose what is wrong."}
	}
	note, err := cleanNote(sent.Note)
	if err != nil {
		return sent, err
	}
	if note == "" && sent.Reason == ReasonOther {
		return sent, fieldError{"note", "Say what is wrong, so staff know what to look for."}
	}
	sent.Note = note
	sent.Original = strings.TrimSpace(sent.Original)
	if sent.Reason != ReasonStolen {
		sent.Original = ""
	}
	if sent.Original != "" {
		address, err := url.Parse(sent.Original)
		if err != nil || address.Host == "" || (address.Scheme != "https" && address.Scheme != "http") ||
			len(sent.Original) > addressLimit {
			return sent, fieldError{"original", "Paste the whole link, starting with https://."}
		}
	}
	return sent, nil
}

func (s *Service) ReportWork(ctx context.Context, reporter, id uuid.UUID, sent ReportRequest) error {
	sent, err := cleanReport(sent, workReasons)
	if err != nil {
		return err
	}
	return s.keepReport(ctx, reporter, &id, sent, `
		select owner_id from works
		 where id = $1 and lifecycle = 'published' and deleted_at is null and taken_down_at is null for update
	`, id)
}

func (s *Service) ReportProfile(ctx context.Context, reporter uuid.UUID, handle string, sent ReportRequest) error {
	sent, err := cleanReport(sent, profileReasons)
	if err != nil {
		return err
	}
	return s.keepReport(ctx, reporter, nil, sent, `select id from users where username = $1 for update`, handle)
}

// keepReport adds to the open case, where a second report from one person replaces their first
func (s *Service) keepReport(
	ctx context.Context, reporter uuid.UUID, work *uuid.UUID, sent ReportRequest, about string, key any,
) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin a report: %w", err)
	}
	defer tx.Rollback(ctx)
	var account *uuid.UUID
	err = tx.QueryRow(ctx, about, key).Scan(&account)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNothingReported
	}
	if err != nil {
		return fmt.Errorf("read what is reported: %w", err)
	}
	if account != nil && *account == reporter {
		return ErrOwnReport
	}
	var recent int
	if err := tx.QueryRow(ctx, `
		select count(*) from reports where reporter_id = $1 and created_at > now() - interval '1 hour'
	`, reporter).Scan(&recent); err != nil {
		return fmt.Errorf("count recent reports: %w", err)
	}
	if recent >= reportHourlyLimit {
		return ErrTooManyReports
	}
	var open uuid.UUID
	err = tx.QueryRow(ctx, `
		select id from cases
		 where closed_at is null and work_id is not distinct from $1 and ($1::uuid is not null or account_id = $2)
	`, work, account).Scan(&open)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `insert into cases (work_id, account_id) values ($1, $2) returning id`, work, account).Scan(&open)
	}
	if err != nil {
		return fmt.Errorf("find the case for a report: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		insert into reports (case_id, reporter_id, reason, note, original) values ($1, $2, $3, $4, $5)
		on conflict (case_id, reporter_id) do update
		   set reason = excluded.reason, note = excluded.note, original = excluded.original, created_at = now()
	`, open, reporter, sent.Reason, sent.Note, sent.Original); err != nil {
		return fmt.Errorf("keep a report: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit a report: %w", err)
	}
	return nil
}

func (s *Service) AskAgain(ctx context.Context, owner, id uuid.UUID, rawNote string) error {
	note, err := cleanNote(rawNote)
	if err != nil {
		return err
	}
	if note == "" {
		return fieldError{"note", "Say what you changed."}
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin asking for another look: %w", err)
	}
	defer tx.Rollback(ctx)
	asked, err := tx.Exec(ctx, `
		update works set takedown_asked_at = now()
		 where id = $1 and owner_id = $2 and deleted_at is null
		   and taken_down_at is not null and takedown_asked_at is null and not takedown_final
	`, id, owner)
	if err != nil {
		return fmt.Errorf("ask for another look: %w", err)
	}
	if asked.RowsAffected() == 0 {
		return ErrCannotAsk
	}
	drafted, err := s.works.DraftedChanges(ctx, tx, id)
	if err != nil {
		return fmt.Errorf("read unpublished changes: %w", err)
	}
	if drafted.Any {
		return ErrPublishFirst
	}
	if _, err := tx.Exec(ctx, `insert into cases (work_id, account_id, again_note) values ($1, $2, $3)`, id, owner, note); err != nil {
		return fmt.Errorf("open a case for another look: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit asking for another look: %w", err)
	}
	return nil
}

func (h *Handlers) ReportWork(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	h.report(c, "No such work.", "You can't report your own work.", func(reporter uuid.UUID, sent ReportRequest) error {
		return h.staff.ReportWork(c.Request.Context(), reporter, id, sent)
	})
}

func (h *Handlers) ReportProfile(c *gin.Context) {
	h.report(c, "No such profile.", "You can't report your own profile.", func(reporter uuid.UUID, sent ReportRequest) error {
		return h.staff.ReportProfile(c.Request.Context(), reporter, c.Param("handle"), sent)
	})
}

func (h *Handlers) report(c *gin.Context, missing, own string, keep func(uuid.UUID, ReportRequest) error) {
	reporter, ok := api.SignedIn(c, "sending a report")
	if !ok {
		return
	}
	var sent ReportRequest
	if err := api.DecodeOneJSON(c.Request.Body, &sent); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the reason and note as JSON.")
		return
	}
	err := keep(reporter.ID, sent)
	var field fieldError
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.As(err, &field):
		api.RefuseField(c, http.StatusBadRequest, field.field, field.message)
	case errors.Is(err, ErrNothingReported):
		api.Refuse(c, http.StatusNotFound, missing)
	case errors.Is(err, ErrOwnReport):
		api.Refuse(c, http.StatusForbidden, own)
	case errors.Is(err, ErrTooManyReports):
		api.Refuse(c, http.StatusTooManyRequests, "You have sent 20 reports in the last hour. Try again in an hour.")
	default:
		api.Refuse(c, http.StatusInternalServerError, "Illarin could not send your report. Try again.")
	}
}

func (h *Handlers) AskAgain(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	owner, ok := api.Verified(c, "asking staff to look again")
	if !ok {
		return
	}
	var request AskAgainRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the note as JSON.")
		return
	}
	err := h.staff.AskAgain(c.Request.Context(), owner.ID, id, request.Note)
	var field fieldError
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.As(err, &field):
		api.RefuseField(c, http.StatusBadRequest, field.field, field.message)
	case errors.Is(err, ErrPublishFirst):
		api.Refuse(c, http.StatusConflict, "Publish your changes first, so staff can see them.")
	case errors.Is(err, ErrCannotAsk), errors.Is(err, work.ErrNotFound):
		api.Refuse(c, http.StatusConflict, "You can't ask about this one any more.")
	default:
		api.Refuse(c, http.StatusInternalServerError, "Illarin could not send that. Try again.")
	}
}
