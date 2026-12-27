package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	ErrNotModerator = errors.New("account is not a moderator")
	ErrCannotJoin   = errors.New("the account has no verified email, or is suspended or closing")
)

func (s *Service) Team(ctx context.Context) ([]Member, error) {
	rows, err := s.pool.Query(ctx, `
		select person.username, coalesce(profile.display_name, ''), avatar.id, person.role,
		       person.two_step_since is not null, person.staff_since
		  from users person
		  left join public_profiles profile on profile.user_id = person.id
		  left join profile_media avatar on avatar.id = profile.avatar_media_id and avatar.blob_id is not null
		 where person.role in ('admin', 'moderator')
		 order by person.role, person.username
	`)
	if err != nil {
		return nil, fmt.Errorf("list the team: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Member, error) {
		var one Member
		var avatar *uuid.UUID
		if err := row.Scan(&one.Handle, &one.DisplayName, &avatar, &one.Role, &one.TwoStep, &one.Since); err != nil {
			return Member{}, fmt.Errorf("read a team member: %w", err)
		}
		if avatar != nil {
			one.AvatarURL = account.PictureURL(account.Avatar, *avatar, media.ImageSizeVersion)
		}
		return one, nil
	})
}

func (s *Service) AddModerator(ctx context.Context, admin api.Account, handle string) (uuid.UUID, error) {
	done := deed{actor: admin.ID, action: ActionAddModerator}
	return s.changeAccount(ctx, handle, done, func(tx pgx.Tx, subject uuid.UUID, _ bool) error {
		made, err := tx.Exec(ctx, `
			update users set role = 'moderator', staff_since = now()
			 where id = $1 and email_verified_at is not null and closing_since is null
			   and not exists (select from active_locks where user_id = $1)
		`, subject)
		if err != nil {
			return fmt.Errorf("add a moderator: %w", err)
		}
		if made.RowsAffected() == 0 {
			return ErrCannotJoin
		}
		return nil
	})
}

func (s *Service) RemoveModerator(ctx context.Context, admin api.Account, handle string) (uuid.UUID, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("begin removing a moderator: %w", err)
	}
	defer tx.Rollback(ctx)
	var subject uuid.UUID
	err = tx.QueryRow(ctx, `
		update users set role = 'user', staff_since = null where username = $1 and role = 'moderator' returning id
	`, handle).Scan(&subject)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrNotModerator
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("remove a moderator: %w", err)
	}
	if err := record(ctx, tx, deed{actor: admin.ID, action: ActionRemoveModerator, caseSubject: caseSubject{account: &subject}}); err != nil {
		return uuid.Nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("commit removing a moderator: %w", err)
	}
	return subject, nil
}

func (s *Service) SetAlerts(ctx context.Context, admin api.Account, reason string, set func(tx pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin changing the alerts: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := set(tx); err != nil {
		return err
	}
	if err := record(ctx, tx, deed{actor: admin.ID, action: ActionChangeAlerts, reason: reason}); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit changing the alerts: %w", err)
	}
	return nil
}

func (h *Handlers) GetTeam(c *gin.Context) {
	if _, ok := api.Admin(c, "see the team"); !ok {
		return
	}
	members, err := h.staff.Team(c.Request.Context())
	if err != nil {
		api.Fail(c, err, "Could not list the team.")
		return
	}
	channels, err := h.alerts.Channels(c.Request.Context())
	if err != nil {
		api.Fail(c, err, "Could not read where alerts go.")
		return
	}
	team := Team{Members: members, Alerts: make([]AlertChannel, len(channels))}
	for i, one := range channels {
		team.Alerts[i] = AlertChannel{Kind: AlertKind(one.Kind), Discord: one.Discord, Email: one.Email}
	}
	c.JSON(http.StatusOK, team)
}

func (h *Handlers) AddModerator(c *gin.Context) {
	admin, ok := api.Admin(c, "add a moderator")
	if !ok {
		return
	}
	subject, err := h.staff.AddModerator(c.Request.Context(), admin, c.Param("handle"))
	switch {
	case errors.Is(err, ErrStaffTarget):
		api.Refuse(c, http.StatusConflict, "They're already on the team.")
	case errors.Is(err, ErrCannotJoin):
		api.Refuse(c, http.StatusConflict, "They need a verified email, and an account that isn't suspended or being deleted.")
	case refuseAccountChange(c, err):
	default:
		h.accounts.TellModerator(c.Request.Context(), subject, true)
		c.Status(http.StatusNoContent)
	}
}

func (h *Handlers) RemoveModerator(c *gin.Context) {
	admin, ok := api.Admin(c, "remove a moderator")
	if !ok {
		return
	}
	subject, err := h.staff.RemoveModerator(c.Request.Context(), admin, c.Param("handle"))
	switch {
	case errors.Is(err, ErrNotModerator):
		api.Refuse(c, http.StatusConflict, "They aren't a moderator.")
	case refuseAccountChange(c, err):
	default:
		h.accounts.TellModerator(c.Request.Context(), subject, false)
		c.Status(http.StatusNoContent)
	}
}

func alertAddress(c *gin.Context) (alert.Kind, alert.Via, bool) {
	kind, via := alert.Kind(c.Param("kind")), alert.Via(c.Param("via"))
	if !kind.Valid() || !via.Valid() {
		api.Refuse(c, http.StatusNotFound, "No such alert.")
		return "", "", false
	}
	return kind, via, true
}

func (h *Handlers) SetAlerts(c *gin.Context) {
	admin, ok := api.Admin(c, "change where alerts go")
	if !ok {
		return
	}
	kind, via, ok := alertAddress(c)
	if !ok {
		return
	}
	var request AlertRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the address as JSON.")
		return
	}
	about := map[alert.Kind]string{alert.Reports: "New reports", alert.Trouble: "Something breaks"}[kind] + ", " +
		map[alert.Via]string{alert.Discord: "Discord", alert.Email: "email"}[via]
	err := h.staff.SetAlerts(c.Request.Context(), admin, about, func(tx pgx.Tx) error {
		return h.alerts.Set(c.Request.Context(), tx, kind, via, request.Address)
	})
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.Is(err, alert.ErrNotDiscord):
		api.RefuseField(c, http.StatusBadRequest, "address", "That isn't a Discord webhook address.")
	case errors.Is(err, alert.ErrNotEmail):
		api.RefuseField(c, http.StatusBadRequest, "address", "That isn't an email address.")
	default:
		api.Fail(c, err, "Could not save that. Try again.")
	}
}

func (h *Handlers) TestAlerts(c *gin.Context) {
	if _, ok := api.Admin(c, "send a test"); !ok {
		return
	}
	kind, via, ok := alertAddress(c)
	if !ok {
		return
	}
	err := h.alerts.Test(c.Request.Context(), kind, via)
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.Is(err, alert.ErrNotSet):
		api.Refuse(c, http.StatusConflict, "Nothing is set there yet.")
	case errors.Is(err, alert.ErrNotTaken) && via == alert.Discord:
		api.Refuse(c, http.StatusBadGateway, "Discord didn't accept it. Check the webhook address.")
	case errors.Is(err, alert.ErrNotTaken):
		api.Refuse(c, http.StatusBadGateway, "The email wasn't sent.")
	default:
		api.Fail(c, err, "Could not send a test.")
	}
}
