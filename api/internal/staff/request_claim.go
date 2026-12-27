package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const keptFor = "1 year"

// prefers a claim the owner can still dispute
func (s *Service) ClaimOn(ctx context.Context, owner, work uuid.UUID) (Claim, error) {
	var claim Claim
	err := s.pool.QueryRow(ctx, `
		select request.number, request.name, request.what, request.what_link, place.state, place.back_at,
		       (select count(*)::int from upheld_claims where account_id = $2)
		  from takedown_places place
		  join takedown_requests request on request.number = place.request
		  join works work on work.id = place.work_id
		 where work.id = $1 and work.owner_id = $2 and work.taken_down_at is not null
		   and request.about = 'copyright' and place.`+standing+`
		   and exists (select from takedown_places cause join takedown_requests asked on asked.number = cause.request
		                where cause.work_id = $1 and cause.took_down and cause.`+standing+` and asked.about = 'copyright')
		 order by place.state = 'down' desc, place.state = 'final' desc, place.state = 'court' desc,
		          place.back_at desc, request.number desc limit 1
	`, work, owner).Scan(&claim.Request, &claim.Claimant, &claim.What, &claim.WhatLink, &claim.State, &claim.Until, &claim.Count)
	if errors.Is(err, pgx.ErrNoRows) {
		return Claim{}, ErrRequestNotFound
	}
	return claim, wrap("read the claim on a work", err)
}

func cleanDispute(sent DisputeForm) (DisputeForm, error) {
	if !sent.Mistake {
		return sent, fieldError{"mistake", mustBeTrue}
	}
	if !sent.Court {
		return sent, fieldError{"court", "You can only dispute a claim if you accept this."}
	}
	if err := cleanFields(
		rule{"name", &sent.Name, 200, "Enter your full name."},
		rule{"address", &sent.Address, 500, "Enter your address."},
		rule{"phone", &sent.Phone, 50, "Enter your phone number."},
		rule{"signed", &sent.Signed, 200, needSigned},
	); err != nil {
		return sent, err
	}
	return sent, cleanSignature(sent.Name, sent.Signed)
}

func (s *Service) Dispute(ctx context.Context, owner, work uuid.UUID, raw DisputeForm) error {
	sent, err := cleanDispute(raw)
	if err != nil {
		return err
	}
	shown, err := s.ClaimOn(ctx, owner, work)
	if err != nil {
		return err
	}
	if shown.Request != sent.Request || shown.State != PlaceStateDown {
		return ErrRequestMoved
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin disputing a claim: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := lockRequest(ctx, tx, sent.Request); err != nil {
		return err
	}
	back := time.Now().Add(timeToSue)
	var name string
	err = tx.QueryRow(ctx, `
		with open as (
			select id from works where id = $2 and owner_id = $3 and taken_down_at is not null
			   and takedown_asked_at is null and not takedown_final for update
		)
		update takedown_places set state = 'disputed', dispute_name = $4, dispute_address = $5, dispute_phone = $6,
		       disputed_at = now(), back_at = $7
		 where request = $1 and work_id in (select id from open) and state = 'down'
		returning work_name
	`, sent.Request, work, owner, sent.Name, sent.Address, sent.Phone, back).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrRequestMoved
	}
	if err != nil {
		return fmt.Errorf("dispute a claim: %w", err)
	}
	if err := touchRequest(ctx, tx, sent.Request); err != nil {
		return err
	}
	if err := queueLetter(ctx, tx, sent.Request, disputedLetter(name, back)); err != nil {
		return err
	}
	return wrap("commit disputing a claim", tx.Commit(ctx))
}

func endClaims(ctx context.Context, tx pgx.Tx, work uuid.UUID) error {
	if _, err := tx.Exec(ctx, `
		with ended as (
			update takedown_places set state = 'back' where work_id = $1 and `+standing+`
			returning request, account_id
		)
		update takedown_requests set changed_at = now() where number in (select request from ended)
	`, work); err != nil {
		return fmt.Errorf("end the claims on a work: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		delete from upheld_claims claim
		 where request in (select request from takedown_places where work_id = $1)
		   and not exists (select from takedown_places place
		                    where place.request = claim.request and place.account_id = claim.account_id and place.`+standing+`)
	`, work); err != nil {
		return fmt.Errorf("stop counting the claims on a work: %w", err)
	}
	return nil
}

// a work stays down while any other claim on it stands
func (s *Service) BringBack(ctx context.Context, now time.Time) error {
	rows, err := s.pool.Query(ctx, `
		select distinct work_id from takedown_places one where state = 'disputed' and back_at <= $1
		   and not exists (select from takedown_places other where other.work_id = one.work_id
		                    and other.`+standing+` and (other.state <> 'disputed' or other.back_at > $1))
		   and not exists (select from works where id = one.work_id and deleted_at is not null)
	`, now)
	if err != nil {
		return fmt.Errorf("list works due back: %w", err)
	}
	works, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return fmt.Errorf("list works due back: %w", err)
	}
	var failed error
	for _, work := range works {
		failed = errors.Join(failed, s.bringBack(ctx, work, now))
	}
	return failed
}

func (s *Service) bringBack(ctx context.Context, work uuid.UUID, now time.Time) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin bringing a work back: %w", err)
	}
	defer tx.Rollback(ctx)
	type claim struct {
		Request  int
		Claimant string
		Due      bool
	}
	rows, err := tx.Query(ctx, `
		select request.number, request.name, place.state = 'disputed' and place.back_at <= $2
		  from takedown_places place join takedown_requests request on request.number = place.request
		 where place.work_id = $1 and place.`+standing+` order by request.number desc for update
	`, work, now)
	if err != nil {
		return fmt.Errorf("lock the claims on a work: %w", err)
	}
	claims, err := pgx.CollectRows(rows, pgx.RowToStructByPos[claim])
	if err != nil {
		return fmt.Errorf("lock the claims on a work: %w", err)
	}
	for _, one := range claims {
		if !one.Due {
			return nil
		}
	}
	if len(claims) == 0 {
		return nil
	}
	owner, name, err := moveBack(ctx, tx, work)
	if errors.Is(err, pgx.ErrNoRows) {
		if _, err := tx.Exec(ctx, `
			update takedown_places set state = 'final' where work_id = $1 and state = 'disputed'
		`, work); err != nil {
			return fmt.Errorf("end the claims on an erased work: %w", err)
		}
		return wrap("commit the end of the claims on an erased work", tx.Commit(ctx))
	}
	if err != nil {
		return fmt.Errorf("bring a work back: %w", err)
	}
	if owner.Valid {
		account := uuid.UUID(owner.Bytes)
		if err := notify.Record(ctx, tx, notify.Event{
			Type: notify.WorkRestored, Account: &account, Work: &work,
			Words: notify.Words{WorkName: name, Claimant: claims[0].Claimant},
		}); err != nil {
			return err
		}
	}
	for _, one := range claims {
		if err := queueLetter(ctx, tx, one.Request, backLetter(name)); err != nil {
			return err
		}
	}
	return wrap("commit bringing a work back", tx.Commit(ctx))
}

func deleteSettled(ctx context.Context, tx pgx.Tx, now time.Time) error {
	if _, err := tx.Exec(ctx, `delete from cases where closed_at < $1::timestamptz - $2::interval`, now, keptFor); err != nil {
		return fmt.Errorf("delete settled reports: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		delete from takedown_requests one
		 where changed_at < $1::timestamptz - $2::interval
		   and (settled_at is not null or withdrawn_at is not null or complete_at is null)
		   and not exists (select from takedown_places where request = one.number and state in ('disputed', 'court'))
	`, now, keptFor); err != nil {
		return fmt.Errorf("delete settled takedown requests: %w", err)
	}
	return nil
}

func (h *Handlers) GetClaim(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	owner, ok := api.SignedIn(c, "reading a claim")
	if !ok {
		return
	}
	claim, err := h.staff.ClaimOn(c.Request.Context(), owner.ID, id)
	if refuseRequest(c, err) {
		return
	}
	c.JSON(http.StatusOK, claim)
}

func (h *Handlers) DisputeClaim(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	owner, ok := api.SignedIn(c, "disputing a claim")
	if !ok {
		return
	}
	var sent DisputeForm
	if !api.ReadBoundedJSON(c, &sent, formBytes, "That's too long to send.") {
		return
	}
	if !refuseRequest(c, h.staff.Dispute(c.Request.Context(), owner.ID, id, sent)) {
		c.Status(http.StatusNoContent)
	}
}
