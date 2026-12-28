package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrStaffTarget  = errors.New("a staff account cannot be suspended or closed")
	ErrNotSuspended = errors.New("account is not suspended")
	ErrClosed       = errors.New("staff already closed this account")
	ErrNotClosed    = errors.New("staff did not close this account")
)

// suspensionDays holds 0 for a suspension that lasts until an admin ends it
var suspensionDays = []int{0, 1, 7, 30}

// changeAccount locks an account, changes it, records who did it and saves all of it together
func (s *Service) changeAccount(
	ctx context.Context, handle string, done deed, change func(tx pgx.Tx, subject uuid.UUID, closed bool) error,
) (uuid.UUID, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("begin changing an account: %w", err)
	}
	defer tx.Rollback(ctx)
	subject, err := lockAccountByHandle(ctx, tx, handle)
	if err != nil {
		return uuid.Nil, err
	}
	var role api.Role
	var closed bool
	if err := tx.QueryRow(ctx, `
		select role, exists (select from active_locks where user_id = users.id and closed) from users where id = $1
	`, subject).Scan(&role, &closed); err != nil {
		return uuid.Nil, fmt.Errorf("read an account to change: %w", err)
	}
	if role != api.RoleUser {
		return uuid.Nil, ErrStaffTarget
	}
	if err := change(tx, subject, closed); err != nil {
		return uuid.Nil, err
	}
	done.account = &subject
	if err := record(ctx, tx, done); err != nil {
		return uuid.Nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("commit changing an account: %w", err)
	}
	return subject, nil
}

func putLock(ctx context.Context, tx pgx.Tx, subject uuid.UUID, admin *uuid.UUID, lock api.Lock) error {
	if _, err := tx.Exec(ctx, `
		insert into account_locks (user_id, closed, reason, locked_by, until, may_copy) values ($1, $2, $3, $4, $5, $6)
		on conflict (user_id) do update
		   set closed = excluded.closed, reason = excluded.reason, locked_by = excluded.locked_by,
		       until = excluded.until, may_copy = excluded.may_copy, locked_at = now()
	`, subject, lock.Closed, lock.Reason, admin, lock.Until, lock.MayCopy); err != nil {
		return fmt.Errorf("lock an account: %w", err)
	}
	return nil
}

func (s *Service) Suspend(ctx context.Context, admin api.Account, handle, rawReason string, days int) (uuid.UUID, api.Lock, error) {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return uuid.Nil, api.Lock{}, err
	}
	lock := api.Lock{Reason: reason, MayCopy: true}
	if days > 0 {
		until := time.Now().Add(time.Duration(days) * 24 * time.Hour)
		lock.Until = &until
	}
	done := deed{actor: admin.ID, action: ActionSuspend, reason: reason, until: lock.Until}
	subject, err := s.changeAccount(ctx, handle, done, func(tx pgx.Tx, subject uuid.UUID, closed bool) error {
		if closed {
			return ErrClosed
		}
		if err := putLock(ctx, tx, subject, &admin.ID, lock); err != nil {
			return err
		}
		return finish(ctx, tx, admin.ID, caseSubject{account: &subject}, OutcomeSuspended)
	})
	return subject, lock, err
}

func (s *Service) EndSuspension(ctx context.Context, admin api.Account, handle string) (uuid.UUID, error) {
	done := deed{actor: admin.ID, action: ActionEndSuspension}
	return s.changeAccount(ctx, handle, done, func(tx pgx.Tx, subject uuid.UUID, _ bool) error {
		ended, err := tx.Exec(ctx, `
			delete from account_locks where user_id = $1 and not closed and (until is null or until > now())
		`, subject)
		if err != nil {
			return fmt.Errorf("end a suspension: %w", err)
		}
		if ended.RowsAffected() == 0 {
			return ErrNotSuspended
		}
		return nil
	})
}

// CloseAccount hides an account now and answers when it is erased
func (s *Service) CloseAccount(ctx context.Context, admin api.Account, handle, rawReason string, mayCopy bool) (uuid.UUID, time.Time, error) {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return uuid.Nil, time.Time{}, err
	}
	var erased time.Time
	done := deed{actor: admin.ID, action: ActionCloseAccount, reason: reason}
	subject, err := s.changeAccount(ctx, handle, done, func(tx pgx.Tx, subject uuid.UUID, closed bool) error {
		if closed {
			return ErrClosed
		}
		var err error
		if erased, err = account.HideClosed(ctx, tx, subject, time.Now()); err != nil {
			return err
		}
		if err := putLock(ctx, tx, subject, &admin.ID, api.Lock{Closed: true, Reason: reason, MayCopy: mayCopy}); err != nil {
			return err
		}
		return finishAll(ctx, tx, admin.ID, subject, OutcomeClosed)
	})
	return subject, erased, err
}

func (s *Service) ReopenAccount(ctx context.Context, admin api.Account, handle string) (uuid.UUID, error) {
	done := deed{actor: admin.ID, action: ActionReopenAccount}
	return s.changeAccount(ctx, handle, done, func(tx pgx.Tx, subject uuid.UUID, closed bool) error {
		if !closed {
			return ErrNotClosed
		}
		return reopen(ctx, tx, subject)
	})
}

func reopen(ctx context.Context, tx pgx.Tx, subject uuid.UUID) error {
	if _, err := tx.Exec(ctx, `delete from account_locks where user_id = $1 and closed`, subject); err != nil {
		return fmt.Errorf("reopen an account: %w", err)
	}
	return account.ShowReopened(ctx, tx, subject)
}

func (h *Handlers) SuspendAccount(c *gin.Context) {
	admin, ok := api.Admin(c, "suspend an account")
	if !ok {
		return
	}
	var request SuspendRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil || !slices.Contains(suspensionDays, request.Days) {
		api.Refuse(c, http.StatusBadRequest, "Suspend for 1, 7 or 30 days, or until you end it.")
		return
	}
	subject, lock, err := h.staff.Suspend(c.Request.Context(), admin, c.Param("handle"), request.Reason, request.Days)
	if refuseAccountChange(c, err) {
		return
	}
	h.accounts.TellSuspended(c.Request.Context(), subject, lock.Reason, lock.Until)
	c.Status(http.StatusNoContent)
}

func (h *Handlers) EndSuspension(c *gin.Context) {
	admin, ok := api.Admin(c, "end a suspension")
	if !ok {
		return
	}
	subject, err := h.staff.EndSuspension(c.Request.Context(), admin, c.Param("handle"))
	if refuseAccountChange(c, err) {
		return
	}
	h.accounts.TellSuspensionEnded(c.Request.Context(), subject)
	c.Status(http.StatusNoContent)
}

func (h *Handlers) CloseAccount(c *gin.Context) {
	admin, ok := api.Admin(c, "close an account")
	if !ok {
		return
	}
	var request CloseRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the reason as JSON.")
		return
	}
	subject, erased, err := h.staff.CloseAccount(c.Request.Context(), admin, c.Param("handle"), request.Reason, !request.NoCopy)
	if refuseAccountChange(c, err) {
		return
	}
	h.accounts.TellClosed(c.Request.Context(), subject, request.Reason, erased, !request.NoCopy)
	h.tellOwnerIfPaying(c, subject)
	c.Status(http.StatusNoContent)
}

func (h *Handlers) ReopenAccount(c *gin.Context) {
	admin, ok := api.Admin(c, "reopen an account")
	if !ok {
		return
	}
	subject, err := h.staff.ReopenAccount(c.Request.Context(), admin, c.Param("handle"))
	if refuseAccountChange(c, err) {
		return
	}
	h.accounts.TellReopened(c.Request.Context(), subject)
	c.Status(http.StatusNoContent)
}

func refuseAccountChange(c *gin.Context, err error) bool {
	switch {
	case err == nil:
		return false
	case errors.Is(err, ErrInvalidReason):
		api.RefuseField(c, http.StatusBadRequest, "reason", reasonNeeded)
	case errors.Is(err, ErrProfileNotFound):
		api.Refuse(c, http.StatusNotFound, "Nobody has that handle.")
	case errors.Is(err, ErrStaffTarget):
		api.Refuse(c, http.StatusConflict, "They're staff. Remove their role first.")
	case errors.Is(err, ErrNotSuspended):
		api.Refuse(c, http.StatusConflict, "They aren't suspended.")
	case errors.Is(err, ErrClosed):
		api.Refuse(c, http.StatusConflict, "That account is already closed.")
	case errors.Is(err, ErrNotClosed):
		api.Refuse(c, http.StatusConflict, "Staff didn't close that account.")
	default:
		api.Fail(c, err, "That account didn't change. Try again.")
	}
	return true
}
