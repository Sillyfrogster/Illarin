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
	noteLimit    = 1000
	addressLimit = 500
	wholeLink    = "Paste the whole link, starting with https://."
)

var (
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

func cleanNote(raw string) (string, error) { return cleanText("note", raw, noteLimit) }

func cleanText(field, raw string, most int) (string, error) {
	text := strings.TrimSpace(strings.ReplaceAll(raw, "\r\n", "\n"))
	if strings.ContainsFunc(text, func(char rune) bool { return char != '\n' && unicode.IsControl(char) }) {
		return "", fieldError{field, "Use plain text without control characters."}
	}
	if utf8.RuneCountInString(text) > most {
		return "", fieldError{field, fmt.Sprintf("Keep this to %d characters or fewer.", most)}
	}
	return text, nil
}

func isWebLink(raw string) bool {
	address, err := url.Parse(raw)
	return err == nil && address.Host != "" && (address.Scheme == "https" || address.Scheme == "http") && len(raw) <= addressLimit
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
	if sent.Original != "" && !isWebLink(sent.Original) {
		return sent, fieldError{"original", wholeLink}
	}
	return sent, nil
}

func (s *Service) ReportWork(ctx context.Context, reporter, id uuid.UUID, sent ReportRequest) error {
	sent, err := cleanReport(sent, workReasons)
	if err != nil {
		return err
	}
	return s.keepReport(ctx, reporter, caseSubject{work: &id}, sent, `
		select owner_id from works where id = $1 and id in (select id from linked_works) for update
	`, id)
}

func (s *Service) ReportProfile(ctx context.Context, reporter uuid.UUID, handle string, sent ReportRequest) error {
	sent, err := cleanReport(sent, profileReasons)
	if err != nil {
		return err
	}
	return s.keepReport(ctx, reporter, caseSubject{}, sent, `select id from users where username = $1 for update`, handle)
}

// keepReport adds to the open case, where a second report from one person replaces their first
func (s *Service) keepReport(
	ctx context.Context, reporter uuid.UUID, about caseSubject, sent ReportRequest, find string, key any,
) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin a report: %w", err)
	}
	defer tx.Rollback(ctx)
	err = tx.QueryRow(ctx, find, key).Scan(&about.account)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNothingReported
	}
	if err != nil {
		return fmt.Errorf("read what is reported: %w", err)
	}
	if about.account != nil && *about.account == reporter {
		return ErrOwnReport
	}
	var open uuid.UUID
	err = tx.QueryRow(ctx, `
		select id from cases
		 where closed_at is null and work_id is not distinct from $1 and setup_id is not distinct from $3
		   and (coalesce($1::uuid, $3::uuid) is not null or account_id = $2)
	`, about.work, about.account, about.setup).Scan(&open)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			insert into cases (work_id, account_id, setup_id) values ($1, $2, $3) returning id
		`, about.work, about.account, about.setup).Scan(&open)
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
	if err := tellReported(ctx, tx, open, sent.Reason); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit a report: %w", err)
	}
	return nil
}

func (s *Service) AskAgain(ctx context.Context, owner, id uuid.UUID, rawNote string) error {
	return s.askAgain(ctx, caseSubject{account: &owner, work: &id}, rawNote, `
		update works set takedown_asked_at = now()
		 where id = $1 and owner_id = $2 and deleted_at is null
		   and taken_down_at is not null and takedown_asked_at is null and not takedown_final
		   and not exists (select from takedown_places where work_id = works.id and state in ('disputed', 'court', 'final'))
	`, id, func(tx pgx.Tx) (bool, error) {
		drafted, err := s.works.DraftedChanges(ctx, tx, id)
		return drafted.Any, err
	})
}

// a creator can ask once per takedown
func (s *Service) askAgain(
	ctx context.Context, about caseSubject, rawNote, mark string, id uuid.UUID, waiting func(tx pgx.Tx) (bool, error),
) error {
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
	asked, err := tx.Exec(ctx, mark, id, about.account)
	if err != nil {
		return fmt.Errorf("ask for another look: %w", err)
	}
	if asked.RowsAffected() == 0 {
		return ErrCannotAsk
	}
	unpublished, err := waiting(tx)
	if err != nil {
		return fmt.Errorf("read unpublished changes: %w", err)
	}
	if unpublished {
		return ErrPublishFirst
	}
	var opened uuid.UUID
	if err := tx.QueryRow(ctx, `
		insert into cases (work_id, account_id, setup_id, again_note) values ($1, $2, $3, $4) returning id
	`, about.work, about.account, about.setup, note).Scan(&opened); err != nil {
		return fmt.Errorf("open a case for another look: %w", err)
	}
	if err := tellStaff(ctx, tx, opened, "Look again", "The creator changed it and wants it back."); err != nil {
		return err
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
	default:
		api.Fail(c, err, "Illarin could not send your report. Try again.")
	}
}

func (h *Handlers) AskAgain(c *gin.Context) { h.askAgain(c, h.staff.AskAgain) }

func (h *Handlers) askAgain(c *gin.Context, ask func(ctx context.Context, owner, id uuid.UUID, note string) error) {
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
	err := ask(c.Request.Context(), owner.ID, id, request.Note)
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
		api.Fail(c, err, "Illarin could not send that. Try again.")
	}
}
