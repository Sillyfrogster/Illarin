package notify

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrCannotStop = errors.New("notifications of that type are always sent")

func (s *Service) Stopped(ctx context.Context, account uuid.UUID) ([]NotificationType, error) {
	rows, err := s.pool.Query(ctx, `select type from stopped_notifications where account_id = $1 order by type`, account)
	if err != nil {
		return nil, fmt.Errorf("list stopped notifications: %w", err)
	}
	stopped, err := pgx.CollectRows(rows, pgx.RowTo[NotificationType])
	if err != nil {
		return nil, fmt.Errorf("list stopped notifications: %w", err)
	}
	return stopped, nil
}

func (s *Service) SetStopped(ctx context.Context, account uuid.UUID, kind Type, stopped bool) error {
	if kind != WorkRecommended && kind != PostPublished && kind != WorkInSetup {
		return ErrCannotStop
	}
	change := `delete from stopped_notifications where account_id = $1 and type = $2`
	if stopped {
		change = `insert into stopped_notifications (account_id, type) values ($1, $2) on conflict do nothing`
	}
	if _, err := s.pool.Exec(ctx, change, account, kind); err != nil {
		return fmt.Errorf("change stopped notifications: %w", err)
	}
	return nil
}

func (h *Handlers) GetStoppedNotifications(c *gin.Context) {
	current, ok := api.SignedIn(c, "reading your notifications")
	if !ok {
		return
	}
	stopped, err := h.notifications.Stopped(c.Request.Context(), current.ID)
	if err != nil {
		api.Fail(c, err, "The notifications you stopped didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, StoppedNotifications{Types: stopped})
}

func (h *Handlers) StopNotifications(c *gin.Context)  { h.setStopped(c, true) }
func (h *Handlers) StartNotifications(c *gin.Context) { h.setStopped(c, false) }

func (h *Handlers) setStopped(c *gin.Context, stopped bool) {
	current, ok := api.SignedIn(c, "changing your notifications")
	if !ok {
		return
	}
	err := h.notifications.SetStopped(c.Request.Context(), current.ID, Type(c.Param("type")), stopped)
	switch {
	case errors.Is(err, ErrCannotStop):
		api.Refuse(c, http.StatusBadRequest, "These notifications can't be turned off.")
	case err != nil:
		api.Fail(c, err, "Your notifications didn't change. Try again.")
	default:
		c.Status(http.StatusNoContent)
	}
}
