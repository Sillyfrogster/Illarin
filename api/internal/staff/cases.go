package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const casePage = 50

// a moderator never sees a case about themselves, because it names who sent the reports
const (
	caseSource = `
	  from cases one
	  left join users person on person.id = one.account_id
	  left join public_profiles profile on profile.user_id = one.account_id
	  left join profile_media avatar on avatar.id = profile.avatar_media_id and avatar.blob_id is not null
	  left join users passer on passer.id = one.passed_by
	  left join users closer on closer.id = one.closed_by
	  left join staff_subjects work on work.id = coalesce(one.work_id, one.setup_id)
	  left join users creator on creator.id = work.owner_id
	  cross join lateral (
	  	select count(*)::int as many, coalesce(bool_or(harm), false) as urgent,
	  	       coalesce((array_agg(reason order by harm desc, created_at))[1], '') as reason
	  	  from (select reason, created_at, reason in ('minors', 'person', 'harmful', 'harassment') as harm
	  	          from reports where case_id = one.id) sent
	  ) said
	 where ($1 or one.account_id is distinct from $2)`

	caseColumns = `
	select one.id, one.opened_at, coalesce(person.username, ''), coalesce(profile.display_name, ''), avatar.id,
	       said.reason, said.many, said.urgent, one.again_note is not null, coalesce(passer.username, ''),
	       coalesce(one.outcome, ''), coalesce(closer.username, ''), one.closed_at, ` + workColumns

	waiting = ` and one.closed_at is null and ($1 or one.passed_at is null)`
)

func (s *Service) scanCase(row pgx.CollectableRow) (Case, error) {
	var one Case
	var avatar *uuid.UUID
	var work workRow
	if err := row.Scan(append([]any{
		&one.ID, &one.OpenedAt, &one.Handle, &one.DisplayName, &avatar, &one.Reason, &one.Reports, &one.Urgent,
		&one.Again, &one.PassedBy, &one.Outcome, &one.ClosedBy, &one.ClosedAt,
	}, work.into()...)...); err != nil {
		return Case{}, err
	}
	if avatar != nil {
		one.AvatarURL = account.PictureURL(account.Avatar, *avatar, media.ImageSizeVersion)
	}
	one.Work = work.shown(s)
	return one, nil
}

func (s *Service) Cases(ctx context.Context, reader api.Account, show, find string, skip int) (Cases, error) {
	admin := reader.Role == api.RoleAdmin
	var found Cases
	if err := s.pool.QueryRow(ctx, `
		select count(*)::int, count(*) filter (where said.urgent)::int,
		       count(*) filter (where one.again_note is not null)::int,
		       count(*) filter (where one.work_id is null and one.setup_id is null)::int, min(one.opened_at)`+caseSource+waiting,
		admin, reader.ID).Scan(&found.Counts.Open, &found.Counts.Urgent, &found.Counts.Again,
		&found.Counts.Profiles, &found.Counts.Oldest); err != nil {
		return Cases{}, fmt.Errorf("count cases: %w", err)
	}
	only := waiting + ` and ($3 <> 'urgent' or said.urgent) and ($3 <> 'again' or one.again_note is not null)
		and ($3 <> 'profiles' or (one.work_id is null and one.setup_id is null))`
	order := `said.urgent desc, one.opened_at, one.id`
	if show == "done" {
		only = ` and one.closed_at is not null and $3 = 'done'`
		order = `one.closed_at desc, one.id`
	}
	rows, err := s.pool.Query(ctx, caseColumns+caseSource+only+`
		   and ($4 = '' or strpos(lower(concat_ws(' ', work.name, person.username, profile.display_name)), lower($4)) > 0)
		 order by `+order+` limit $5 offset $6
	`, admin, reader.ID, show, find, casePage+1, skip)
	if err != nil {
		return Cases{}, fmt.Errorf("list cases: %w", err)
	}
	found.Cases, err = pgx.CollectRows(rows, s.scanCase)
	if err != nil {
		return Cases{}, fmt.Errorf("list cases: %w", err)
	}
	if len(found.Cases) > casePage {
		found.Cases, found.More = found.Cases[:casePage], true
	}
	return found, nil
}

func (s *Service) Case(ctx context.Context, reader api.Account, id uuid.UUID) (CaseDetails, error) {
	rows, err := s.pool.Query(ctx, caseColumns+caseSource+` and one.id = $3`, reader.Role == api.RoleAdmin, reader.ID, id)
	if err != nil {
		return CaseDetails{}, fmt.Errorf("read a case: %w", err)
	}
	var found CaseDetails
	found.Case, err = pgx.CollectExactlyOneRow(rows, s.scanCase)
	if errors.Is(err, pgx.ErrNoRows) {
		return CaseDetails{}, ErrCaseNotFound
	}
	if err != nil {
		return CaseDetails{}, fmt.Errorf("read a case: %w", err)
	}
	var passedAt, takenAt *time.Time
	var again, passed, taken *string
	var takenBy string
	var subject *uuid.UUID
	if err := s.pool.QueryRow(ctx, `
		select one.account_id, one.again_note, one.passed_at, one.passed_note,
		       work.taken_down_at, work.taken_down_reason, coalesce(actor.username, ''), coalesce(work.adult_by_staff, false),
		       case when one.work_id is null and one.setup_id is null then coalesce(profile.biography, '') else '' end, work.created_at,
		       (select coalesce(sum(count), 0) from work_day_counts where work_id = one.work_id and kind in ('download', 'send'))::int
		  from cases one
		  left join staff_subjects work on work.id = coalesce(one.work_id, one.setup_id)
		  left join users actor on actor.id = work.taken_down_by
		  left join public_profiles profile on profile.user_id = one.account_id
		 where one.id = $1
	`, id).Scan(&subject, &again, &passedAt, &passed, &takenAt, &taken, &takenBy, &found.AdultByStaff,
		&found.Biography, &found.PublishedAt, &found.Downloads); err != nil {
		return CaseDetails{}, fmt.Errorf("read a case's notes: %w", err)
	}
	found.Passed = noteAt(found.Case.PassedBy, passedAt, passed)
	found.Asked = noteAt(found.Case.Handle, &found.Case.OpenedAt, again)
	found.TakenDown = noteAt(takenBy, takenAt, taken)
	rows, err = s.pool.Query(ctx, `
		select coalesce(sender.username, ''), report.created_at, report.reason, report.note, report.original, `+workColumns+`
		  from reports report
		  left join users sender on sender.id = report.reporter_id
		  left join shown_works work on work.id::text = substring(report.original from '/a/([0-9a-f-]{36})')
		       and work.lifecycle = 'published'
		  left join users creator on creator.id = work.owner_id
		 where report.case_id = $1 order by report.created_at desc
	`, id)
	if err != nil {
		return CaseDetails{}, fmt.Errorf("read the reports of a case: %w", err)
	}
	found.Said, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (CaseReport, error) {
		var one CaseReport
		var work workRow
		err := row.Scan(append([]any{&one.By, &one.At, &one.Reason, &one.Note, &one.Original}, work.into()...)...)
		one.OriginalWork = work.shown(s)
		return one, err
	})
	if err != nil {
		return CaseDetails{}, fmt.Errorf("read the reports of a case: %w", err)
	}
	found.Record = []RecordEntry{}
	if subject != nil {
		past, err := s.Record(ctx, reader, RecordSearch{Account: subject})
		if err != nil {
			return CaseDetails{}, err
		}
		found.Record = past.Entries
	}
	return found, nil
}

type caseSubject struct{ account, work, setup *uuid.UUID }

func finish(ctx context.Context, tx pgx.Tx, actor uuid.UUID, about caseSubject, outcome Outcome) error {
	rows, err := tx.Query(ctx, `
		with closed as (
			update cases set outcome = $1, closed_by = $2, closed_at = now()
			 where closed_at is null and work_id is not distinct from $3 and setup_id is not distinct from $5
			   and (coalesce($3::uuid, $5::uuid) is not null or account_id = $4)
			returning id
		)
		select reporter_id, created_at from reports
		 where case_id in (select id from closed) and reporter_id is not null and reporter_id <> $2
	`, outcome, actor, about.work, about.account, about.setup)
	if err != nil {
		return fmt.Errorf("close a case: %w", err)
	}
	type sender struct {
		ID uuid.UUID
		At time.Time
	}
	senders, err := pgx.CollectRows(rows, pgx.RowToStructByPos[sender])
	if err != nil {
		return fmt.Errorf("close a case: %w", err)
	}
	answer := notify.ReportActed
	if outcome == OutcomeCleared {
		answer = notify.ReportCleared
	}
	for _, one := range senders {
		if err := notify.Record(ctx, tx, notify.Event{
			Type: answer, Account: &one.ID, Words: notify.Words{ReportedAt: &one.At},
		}); err != nil {
			return err
		}
	}
	return nil
}

func finishAll(ctx context.Context, tx pgx.Tx, actor, account uuid.UUID, outcome Outcome) error {
	rows, err := tx.Query(ctx, `select account_id, work_id, setup_id from cases where account_id = $1 and closed_at is null`, account)
	if err != nil {
		return fmt.Errorf("list the open cases of an account: %w", err)
	}
	open, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (about caseSubject, err error) {
		return about, row.Scan(&about.account, &about.work, &about.setup)
	})
	if err != nil {
		return fmt.Errorf("list the open cases of an account: %w", err)
	}
	for _, about := range open {
		if err := finish(ctx, tx, actor, about, outcome); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) ClearCase(ctx context.Context, actor api.Account, id uuid.UUID) error {
	return s.settleCase(ctx, actor, id, ActionClear, "", func(tx pgx.Tx, about caseSubject) error {
		return finish(ctx, tx, actor.ID, about, OutcomeCleared)
	})
}

func (s *Service) PassCaseOn(ctx context.Context, actor api.Account, id uuid.UUID, rawNote string) error {
	note, err := cleanReason(rawNote)
	if err != nil {
		return err
	}
	return s.settleCase(ctx, actor, id, ActionPassOn, note, func(tx pgx.Tx, _ caseSubject) error {
		if _, err := tx.Exec(ctx, `
			update cases set passed_by = $2, passed_note = $3, passed_at = now() where id = $1
		`, id, actor.ID, note); err != nil {
			return err
		}
		return tellStaff(ctx, tx, id, "Passed to the admins", "A moderator left it for an admin to decide.")
	})
}

func (s *Service) settleCase(
	ctx context.Context, actor api.Account, id uuid.UUID, action Action, note string,
	settle func(tx pgx.Tx, about caseSubject) error,
) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin settling a case: %w", err)
	}
	defer tx.Rollback(ctx)
	var about caseSubject
	var name string
	err = tx.QueryRow(ctx, `
		select one.account_id, one.work_id, one.setup_id, coalesce(work.name, '') from cases one
		  left join staff_subjects work on work.id = coalesce(one.work_id, one.setup_id)
		 where one.id = $1 and one.closed_at is null and ($2 = 'pass_on' or one.again_note is null) for update of one
	`, id, action).Scan(&about.account, &about.work, &about.setup, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrCaseNotFound
	}
	if err != nil {
		return fmt.Errorf("lock a case: %w", err)
	}
	if own(actor, about.account) {
		return ErrOwnWork
	}
	if err := settle(tx, about); err != nil {
		return fmt.Errorf("settle a case: %w", err)
	}
	if err := record(ctx, tx, deed{
		actor: actor.ID, action: action, caseSubject: about, workName: name, reason: note,
	}); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit settling a case: %w", err)
	}
	return nil
}

func skipped(c *gin.Context) (int, bool) {
	skip, err := strconv.Atoi(c.DefaultQuery("skip", "0"))
	if err != nil || skip < 0 {
		api.Refuse(c, http.StatusBadRequest, "Send skip as a number, zero or more.")
		return 0, false
	}
	return skip, true
}

func (h *Handlers) GetCases(c *gin.Context) {
	reader, ok := api.Staff(c, "read reports")
	if !ok {
		return
	}
	skip, ok := skipped(c)
	if !ok {
		return
	}
	found, err := h.staff.Cases(c.Request.Context(), reader, c.Query("show"), c.Query("find"), skip)
	if err != nil {
		api.Fail(c, err, "The reports didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) GetCase(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	reader, ok := api.Staff(c, "read reports")
	if !ok {
		return
	}
	found, err := h.staff.Case(c.Request.Context(), reader, id)
	if errors.Is(err, ErrCaseNotFound) {
		api.Refuse(c, http.StatusNotFound, "That report is gone.")
		return
	}
	if err != nil {
		api.Fail(c, err, "The report didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) ClearCase(c *gin.Context) {
	h.decideAbout(c, "decide about reports", h.staff.ClearCase)
}

func (h *Handlers) PassCaseOn(c *gin.Context) {
	h.decideWithReason(c, "pass on reports", h.staff.PassCaseOn)
}
