package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const recordPage = 50

var ErrEntryNotFound = errors.New("staff record entry not found")

type deed struct {
	actor  uuid.UUID
	action Action
	caseSubject
	workName string
	reason   string
	until    *time.Time
	request  int
}

// record writes a staff decision in the transaction that makes it, so neither exists without the other
func record(ctx context.Context, tx pgx.Tx, done deed) error {
	if _, err := tx.Exec(ctx, `
		insert into staff_record (actor_id, action, account_id, work_id, work_name, reason, until, request_about, setup_id)
		select $1, $2, $3, $4, $5, $6, $7, coalesce(array_agg(distinct account_id), '{}'), $9
		  from takedown_places where request = $8 and account_id is not null
	`, done.actor, done.action, done.account, done.work, done.workName, done.reason, done.until, done.request, done.setup); err != nil {
		return fmt.Errorf("record a staff decision: %w", err)
	}
	return nil
}

type RecordSearch struct {
	By      string
	Find    string
	Account *uuid.UUID
	Work    *uuid.UUID
	After   *uuid.UUID
}

var ownerActions = []Action{ActionGiveSupport, ActionEndSupport}

// hides requests about a moderator from that moderator
func (s *Service) Record(ctx context.Context, reader api.Account, search RecordSearch) (Record, error) {
	var before *time.Time
	if search.After != nil {
		err := s.pool.QueryRow(ctx, `select recorded_at from staff_record where id = $1`, *search.After).Scan(&before)
		if errors.Is(err, pgx.ErrNoRows) {
			return Record{}, ErrEntryNotFound
		}
		if err != nil {
			return Record{}, fmt.Errorf("read where the page starts: %w", err)
		}
	}
	rows, err := s.pool.Query(ctx, `
		select entry.id, entry.recorded_at, entry.action, coalesce(actor.username, ''),
		       coalesce(person.username, ''), entry.work_id, entry.setup_id, entry.work_name, entry.reason, entry.until
		  from staff_record entry
		  left join users actor on actor.id = entry.actor_id
		  left join users person on person.id = entry.account_id
		 where ($1 = '' or actor.username = $1)
		   and ($2 = '' or strpos(lower(concat_ws(' ', person.username, entry.work_name, entry.reason)), lower($2)) > 0)
		   and ($3::uuid is null or entry.account_id = $3)
		   and ($4::timestamptz is null or (entry.recorded_at, entry.id) < ($4, $5::uuid))
		   and ($6::uuid is null or coalesce(entry.work_id, entry.setup_id) = $6)
		   and ($7 or not $8 = any(entry.request_about))
		   and ($10 or entry.action <> all($11))
		 order by entry.recorded_at desc, entry.id desc limit $9
	`, search.By, search.Find, search.Account, before, search.After, search.Work,
		reader.Role == api.RoleAdmin, reader.ID, recordPage+1, reader.Owner, ownerActions)
	if err != nil {
		return Record{}, fmt.Errorf("read the staff record: %w", err)
	}
	page := Record{}
	page.Entries, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (RecordEntry, error) {
		var entry RecordEntry
		err := row.Scan(&entry.ID, &entry.At, &entry.Action, &entry.By, &entry.Handle, &entry.WorkID, &entry.SetupID, &entry.WorkName, &entry.Reason, &entry.Until)
		return entry, err
	})
	if err != nil {
		return Record{}, fmt.Errorf("read the staff record: %w", err)
	}
	if len(page.Entries) > recordPage {
		page.Entries = page.Entries[:recordPage]
		page.More = true
	}
	return page, nil
}

func (s *Service) recordActors(ctx context.Context, reader api.Account) ([]RecordActor, error) {
	rows, err := s.pool.Query(ctx, `
		select actor.username, count(*)::int from staff_record entry
		  join users actor on actor.id = entry.actor_id
		 where $1 or entry.action <> all($2)
		 group by actor.username order by count(*) desc, actor.username
	`, reader.Owner, ownerActions)
	if err != nil {
		return nil, fmt.Errorf("count the staff record: %w", err)
	}
	actors, err := pgx.CollectRows(rows, pgx.RowToStructByPos[RecordActor])
	if err != nil {
		return nil, fmt.Errorf("count the staff record: %w", err)
	}
	return actors, nil
}

func (h *Handlers) GetRecord(c *gin.Context) {
	reader, ok := api.Staff(c, "read the staff record")
	if !ok {
		return
	}
	search := RecordSearch{By: c.Query("by"), Find: c.Query("find")}
	if after := c.Query("after"); after != "" {
		id, err := uuid.Parse(after)
		if err != nil {
			api.RefuseParameter(c, "after", err)
			return
		}
		search.After = &id
	}
	if work := c.Query("work"); work != "" {
		id, err := uuid.Parse(work)
		if err != nil {
			api.RefuseParameter(c, "work", err)
			return
		}
		search.Work = &id
	}
	page, err := h.staff.Record(c.Request.Context(), reader, search)
	if errors.Is(err, ErrEntryNotFound) {
		api.Refuse(c, http.StatusNotFound, "That entry is gone. Open the record again.")
		return
	}
	if err == nil {
		page.Actors, err = h.staff.recordActors(c.Request.Context(), reader)
	}
	if err != nil {
		api.Fail(c, err, "The staff record didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, page)
}
