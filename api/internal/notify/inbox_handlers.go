package notify

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func (h *Handlers) ListNotifications(c *gin.Context) {
	q := api.ReadQuery(c)
	params := ListNotificationsParams{
		Limit:    api.QueryNumber(q, "limit"),
		Before:   api.QueryTime(q, "before"),
		BeforeId: api.QueryID(q, "beforeId"),
	}
	if q.Refused(c) {
		return
	}
	current, ok := api.SignedIn(c, "reading your notifications")
	if !ok {
		return
	}
	if (params.Before == nil) != (params.BeforeId == nil) {
		api.Refuse(c, http.StatusBadRequest, "Send before and beforeId together, or neither.")
		return
	}
	limit := DefaultPageSize
	if params.Limit != nil {
		limit = *params.Limit
	}
	var after *Cursor
	if params.Before != nil {
		after = &Cursor{Before: *params.Before, BeforeID: uuid.UUID(*params.BeforeId)}
	}
	preference, ok := h.preference(c)
	if !ok {
		return
	}
	page, err := h.notifications.Inbox(c.Request.Context(), current.ID, preference, after, limit)
	if errors.Is(err, ErrPageSize) {
		api.Refuse(c, http.StatusBadRequest, "Ask for between 1 and 50 notifications.")
		return
	}
	if err != nil {
		api.Fail(c, err, "Your notifications didn't load. Try again.")
		return
	}
	sends, err := h.sendAppsFor(c, current.ID, page.Entries)
	if err != nil {
		api.Fail(c, err, "Your notifications didn't load. Try again.")
		return
	}
	listed := NotificationList{Items: make([]Notification, 0, len(page.Entries))}
	for _, entry := range page.Entries {
		listed.Items = append(listed.Items, toAPINotification(entry, sends))
	}
	if page.Next != nil {
		listed.NextCursor = &NotificationCursor{Before: page.Next.Before, BeforeId: page.Next.BeforeID}
	}
	c.JSON(http.StatusOK, listed)
}

func (h *Handlers) preference(c *gin.Context) (work.NSFWPreference, bool) {
	preference, err := h.notifications.accounts.NSFWPreference(c.Request.Context(), api.SessionToken(c))
	if err != nil {
		api.Fail(c, err, "Your notifications didn't load. Try again.")
	}
	return work.NSFWPreference(preference), err == nil
}

func (h *Handlers) CountUnreadNotifications(c *gin.Context) {
	current, ok := api.SignedIn(c, "reading your notifications")
	if !ok {
		return
	}
	preference, ok := h.preference(c)
	if !ok {
		return
	}
	count, err := h.notifications.Unread(c.Request.Context(), current.ID, preference)
	if err != nil {
		api.Fail(c, err, "Your notifications didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, UnreadNotifications{Count: count})
}

func (h *Handlers) MarkAllNotificationsRead(c *gin.Context) {
	current, ok := api.SignedIn(c, "marking your notifications read")
	if !ok {
		return
	}
	if err := h.notifications.MarkAllRead(c.Request.Context(), current.ID); err != nil {
		api.Fail(c, err, "Your notifications weren't marked as read. Try again.")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) RemoveNotification(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	current, ok := api.SignedIn(c, "removing a notification")
	if !ok {
		return
	}
	found, err := h.notifications.Remove(c.Request.Context(), current.ID, id)
	switch {
	case err != nil:
		api.Fail(c, err, "The notification wasn't removed. Try again.")
	case !found:
		api.Refuse(c, http.StatusNotFound, "no such notification")
	default:
		c.Status(http.StatusNoContent)
	}
}

func (h *Handlers) ClearNotifications(c *gin.Context) {
	current, ok := api.SignedIn(c, "clearing your notifications")
	if !ok {
		return
	}
	if err := h.notifications.Clear(c.Request.Context(), current.ID); err != nil {
		api.Fail(c, err, "Your notifications weren't cleared. Try again.")
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *Handlers) sendAppsFor(
	c *gin.Context,
	account uuid.UUID,
	entries []Entry,
) (map[uuid.UUID][]NotificationSendApp, error) {
	updated := make([]uuid.UUID, 0, len(entries))
	seen := make(map[uuid.UUID]bool, len(entries))
	for _, entry := range entries {
		if entry.Type != WorkUpdated || entry.Work == nil || seen[*entry.Work] {
			continue
		}
		seen[*entry.Work] = true
		updated = append(updated, *entry.Work)
	}
	holders, err := h.notifications.sends.UpdatableApps(c.Request.Context(), account, updated)
	if err != nil {
		return nil, err
	}
	offered := make(map[uuid.UUID][]NotificationSendApp, len(entries))
	for _, entry := range entries {
		var apps []connect.AppState
		switch {
		case entry.Work == nil:
			continue
		case entry.Type == WorkUpdated:
			apps = holders[*entry.Work]
		case entry.Type == DeliveryFailed:
			if apps, err = h.retryable(c.Request.Context(), account, entry); err != nil {
				return nil, err
			}
		}
		for _, state := range apps {
			offered[entry.ID] = append(offered[entry.ID], NotificationSendApp{
				ConnectedAppId: state.ConnectedAppID,
				Name:           state.Name,
				AppName:        state.AppName,
				Waiting:        waitingToCollect(state),
			})
		}
		slices.SortFunc(offered[entry.ID], byName)
	}
	return offered, nil
}

// a delivery that arrived since the failure leaves nothing to send again
func (h *Handlers) retryable(ctx context.Context, account uuid.UUID, entry Entry) ([]connect.AppState, error) {
	found, err := h.notifications.sends.WorkApps(ctx, account, *entry.Work)
	if errors.Is(err, connect.ErrWorkNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return slices.DeleteFunc(found.Items, func(state connect.AppState) bool {
		arrived := state.Send != nil && state.Send.State == connect.StateDelivered
		return !state.CanReceive || arrived || entry.Words.ConnectedAppID == nil || state.ConnectedAppID != *entry.Words.ConnectedAppID
	}), nil
}

// waitingToCollect says whether a send of the work is already waiting for the connected app.
func waitingToCollect(state connect.AppState) bool {
	if state.Send == nil {
		return false
	}
	return state.Send.State == connect.StateQueued || state.Send.State == connect.StateReleased
}

// byName keeps the sends an entry offers in the order a reader would read them.
func byName(first, second NotificationSendApp) int {
	if named := strings.Compare(first.AppName, second.AppName); named != 0 {
		return named
	}
	return strings.Compare(first.Name, second.Name)
}

func toAPINotification(
	entry Entry,
	sends map[uuid.UUID][]NotificationSendApp,
) Notification {
	shown := Notification{
		Id: entry.ID, Type: NotificationType(entry.Type), CreatedAt: entry.CreatedAt, ReadAt: entry.ReadAt,
	}
	if entry.Work != nil {
		shown.Work = &NotificationWork{
			Id: *entry.Work, Name: entry.Words.WorkName, Type: entry.WorkType, Cover: optional(entry.Cover),
		}
	}
	if entry.Post != nil {
		shown.Post = &NotificationPost{
			Slug: entry.Post.Slug, Title: entry.Post.Title, Picture: optional(entry.Post.Picture),
		}
	}
	if entry.Setup != nil {
		shown.Setup = &NotificationSetup{Id: entry.Setup.ID, Name: entry.Setup.Name}
	}
	if entry.Type == WorkErased {
		shown.ErasedName = &entry.Words.WorkName
	}
	shown.ReportedAt = entry.Words.ReportedAt
	shown.Reason = optional(entry.Words.Reason)
	shown.Claimant = optional(entry.Words.Claimant)
	shown.AppName = optional(entry.Words.AppName)
	shown.AppSaid = optional(entry.Words.AppSaid)
	shown.Review = optional(entry.Review)
	if entry.By != nil {
		shown.By = &NotificationPerson{
			Handle: entry.By.Handle, Name: entry.By.Name, Picture: optional(entry.By.Picture),
		}
	}
	if offered := sends[entry.ID]; len(offered) > 0 {
		shown.SendTo = &offered
	}
	if entry.Type == SupportGiven {
		shown.Support = &NotificationSupport{Named: entry.Words.Named, Until: entry.Words.Until}
	}
	if entry.Type == WorkUpdated {
		shown.Update = &NotificationUpdate{
			Number: entry.Words.UpdateNumber, Summary: entry.Words.Summary, Count: entry.Count,
			VersionLabel: optional(entry.Words.VersionLabel),
		}
	}
	return shown
}

func optional(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}
