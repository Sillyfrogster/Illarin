package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrWrongRole  = errors.New("the account's role does not allow this change")
	ErrOwner      = errors.New("the owner's role cannot change here")
	ErrCannotJoin = errors.New("the account has no verified email, or is suspended or closing")
)

func (s *Service) Team(ctx context.Context) ([]Member, error) {
	rows, err := s.pool.Query(ctx, `
		select person.username, coalesce(profile.display_name, ''), avatar.id, person.role, person.is_owner,
		       person.two_step_since is not null, person.staff_since
		  from users person
		  left join public_profiles profile on profile.user_id = person.id
		  left join profile_media avatar on avatar.id = profile.avatar_media_id and avatar.blob_id is not null
		 where person.role in ('admin', 'moderator')
		 order by person.is_owner desc, person.role, person.username
	`)
	if err != nil {
		return nil, fmt.Errorf("list the team: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Member, error) {
		var one Member
		var avatar *uuid.UUID
		if err := row.Scan(&one.Handle, &one.DisplayName, &avatar, &one.Role, &one.Owner, &one.TwoStep, &one.Since); err != nil {
			return Member{}, fmt.Errorf("read a team member: %w", err)
		}
		if avatar != nil {
			one.AvatarURL = account.PictureURL(account.Avatar, *avatar, media.ImageSizeVersion)
		}
		return one, nil
	})
}

type roleChange struct {
	action  Action
	from    []api.Role
	to      api.Role
	may     func(c *gin.Context, action string) (api.Account, bool)
	trying  string
	refusal string
}

var (
	addModerator = roleChange{
		action: ActionAddModerator, from: []api.Role{api.RoleUser}, to: api.RoleModerator,
		may: api.Admin, trying: "add a moderator", refusal: "They're already on the team.",
	}
	removeModerator = roleChange{
		action: ActionRemoveModerator, from: []api.Role{api.RoleModerator}, to: api.RoleUser,
		may: api.Admin, trying: "remove a moderator", refusal: "They aren't a moderator.",
	}
	addAdmin = roleChange{
		action: ActionAddAdmin, from: []api.Role{api.RoleUser, api.RoleModerator}, to: api.RoleAdmin,
		may: api.Owner, trying: "add an admin", refusal: "They're already an admin.",
	}
	removeAdmin = roleChange{
		action: ActionRemoveAdmin, from: []api.Role{api.RoleAdmin}, to: api.RoleUser,
		may: api.Owner, trying: "remove an admin", refusal: "They aren't an admin.",
	}
)

const mayJoin = `email_verified_at is not null and closing_since is null
	and not exists (select from active_locks where user_id = users.id)`

func (s *Service) changeRole(ctx context.Context, actor api.Account, handle string, change roleChange) (uuid.UUID, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return uuid.Nil, fmt.Errorf("begin changing a role: %w", err)
	}
	defer tx.Rollback(ctx)
	subject, err := lockAccountByHandle(ctx, tx, handle)
	if err != nil {
		return uuid.Nil, err
	}
	var role api.Role
	var owner, joins bool
	if err := tx.QueryRow(ctx, `select role, is_owner, `+mayJoin+` from users where id = $1`, subject).Scan(&role, &owner, &joins); err != nil {
		return uuid.Nil, fmt.Errorf("read a role: %w", err)
	}
	switch {
	case !slices.Contains(change.from, role):
		return uuid.Nil, ErrWrongRole
	case owner:
		return uuid.Nil, ErrOwner
	case change.to != api.RoleUser && !joins:
		return uuid.Nil, ErrCannotJoin
	}
	if _, err := tx.Exec(ctx, `
		update users set role = $2, staff_since = case when $2 <> 'user' then coalesce(staff_since, now()) end where id = $1
	`, subject, change.to); err != nil {
		return uuid.Nil, fmt.Errorf("change a role: %w", err)
	}
	if err := record(ctx, tx, deed{actor: actor.ID, action: change.action, caseSubject: caseSubject{account: &subject}}); err != nil {
		return uuid.Nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return uuid.Nil, fmt.Errorf("commit changing a role: %w", err)
	}
	return subject, nil
}

// the previous owner stays an admin
func SetOwner(ctx context.Context, pool *pgxpool.Pool, handle string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin setting the owner: %w", err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `update users set is_owner = false where is_owner and username <> $1`, handle); err != nil {
		return fmt.Errorf("unset the owner before: %w", err)
	}
	subject, err := lockAccountByHandle(ctx, tx, handle)
	if err != nil {
		return err
	}
	made, err := tx.Exec(ctx, `
		update users set role = 'admin', is_owner = true, staff_since = coalesce(staff_since, now()) where id = $1 and `+mayJoin, subject)
	if err != nil {
		return fmt.Errorf("set the owner: %w", err)
	}
	if made.RowsAffected() == 0 {
		return ErrCannotJoin
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit setting the owner: %w", err)
	}
	return nil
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
		api.Fail(c, err, "The team didn't load. Try again.")
		return
	}
	channels, err := h.alerts.Channels(c.Request.Context())
	if err != nil {
		api.Fail(c, err, "The alert address didn't load. Try again.")
		return
	}
	team := Team{Members: members, Alerts: make([]AlertChannel, len(channels))}
	for i, one := range channels {
		team.Alerts[i] = AlertChannel{Kind: AlertKind(one.Kind), Discord: one.Discord, Email: one.Email}
	}
	c.JSON(http.StatusOK, team)
}

func (h *Handlers) changeRole(change roleChange) gin.HandlerFunc {
	return func(c *gin.Context) {
		actor, ok := change.may(c, change.trying)
		if !ok {
			return
		}
		subject, err := h.staff.changeRole(c.Request.Context(), actor, c.Param("handle"), change)
		switch {
		case errors.Is(err, ErrWrongRole):
			api.Refuse(c, http.StatusConflict, change.refusal)
		case errors.Is(err, ErrOwner):
			api.Refuse(c, http.StatusConflict, "The owner can't be removed here.")
		case errors.Is(err, ErrCannotJoin):
			api.Refuse(c, http.StatusConflict, "They need a verified email, and an account that isn't suspended or being deleted.")
		case refuseAccountChange(c, err):
		default:
			h.accounts.TellRole(c.Request.Context(), subject, change.to)
			c.Status(http.StatusNoContent)
		}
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
		api.Fail(c, err, "That wasn't saved. Try again.")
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
		api.Fail(c, err, "The test wasn't sent. Try again.")
	}
}
