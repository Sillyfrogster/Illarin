package setup

import (
	"context"
	"errors"
	"net/http"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const pageBytes = 1 << 20

type Handlers struct {
	setups   *Service
	accounts *account.Service
}

func NewHandlers(setups *Service, accounts *account.Service) *Handlers {
	return &Handlers{setups: setups, accounts: accounts}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodGet, "/v1/setups", d.JSON, h.ListNames)
	routes.Handle(http.MethodPost, "/v1/setups", d.JSON, h.Create)
	routes.Handle(http.MethodGet, "/v1/setups/deleted", d.JSON, h.ListDeleted)
	routes.Handle(http.MethodGet, "/v1/setups/:id", d.JSON, h.Get)
	routes.Handle(http.MethodPut, "/v1/setups/:id", d.JSON, h.Save)
	routes.Handle(http.MethodDelete, "/v1/setups/:id", d.JSON, h.Delete)
	routes.Handle(http.MethodPost, "/v1/setups/:id/restore", d.JSON, h.Restore)
	routes.Handle(http.MethodPost, "/v1/setups/:id/works", d.JSON, h.Add)
	routes.Handle(http.MethodPost, "/v1/setups/:id/publish", d.JSON, h.Publish)
	routes.Handle(http.MethodPut, "/v1/setups/:id/place", d.JSON, h.SetPlace)
	routes.Handle(http.MethodDelete, "/v1/setups/:id/changes", d.JSON, h.Discard)
	routes.Handle(http.MethodGet, "/v1/setups/:id/connected-apps", d.JSON, h.ListApps)
	routes.Handle(http.MethodGet, "/v1/profiles/:handle/setups", d.JSON, h.ListBy)
	routes.Handle(http.MethodGet, "/v1/works/:id/setups", d.JSON, h.ListWith)
	routes.Handle(http.MethodPut, "/v1/works/:id/setups", d.JSON, h.TurnOff)
	routes.Handle(http.MethodPut, "/v1/works/:id/setups/:setup", d.JSON, h.Hide)
}

func (h *Handlers) reader(c *gin.Context) (Reader, bool) {
	viewer, ok := api.ViewerID(c)
	if !ok {
		return Reader{}, false
	}
	preference, ok := page.ReaderNSFWPreference(c, h.accounts, nil)
	return Reader{ID: viewer, Preference: preference}, ok
}

func (h *Handlers) Get(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	reader, ok := h.reader(c)
	if !ok {
		return
	}
	if reader.App, ok = page.ReaderApp(c, h.accounts, nil); !ok {
		return
	}
	if reader.App != nil && *reader.App == account.AppAny {
		reader.App = nil
	}
	found, err := h.setups.Setup(c.Request.Context(), id, reader)
	answer(c, found, err)
}

func (h *Handlers) ListApps(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	reader, ok := api.SignedIn(c, "sending a setup to an app")
	if !ok {
		return
	}
	found, err := h.setups.Apps(c.Request.Context(), reader.ID, id)
	answer(c, found, err)
}

func (h *Handlers) ListBy(c *gin.Context) {
	q := api.ReadQuery(c)
	adding := api.QueryID(q, "work")
	if q.Refused(c) {
		return
	}
	reader, ok := h.reader(c)
	if !ok {
		return
	}
	found, err := h.setups.By(c.Request.Context(), c.Param("handle"), reader, adding)
	answer(c, SetupList{Setups: found}, err)
}

func (h *Handlers) ListWith(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	reader, ok := h.reader(c)
	if !ok {
		return
	}
	found, err := h.setups.With(c.Request.Context(), id, reader)
	answer(c, found, err)
}

func (h *Handlers) ListNames(c *gin.Context) {
	found, err := h.setups.Listed(c.Request.Context())
	answer(c, SetupNames{Setups: found}, err)
}

func (h *Handlers) ListDeleted(c *gin.Context) {
	maker, ok := api.SignedIn(c, "seeing your deleted setups")
	if !ok {
		return
	}
	found, err := h.setups.Deleted(c.Request.Context(), maker.ID)
	answer(c, DeletedSetups{Setups: found}, err)
}

func (h *Handlers) Create(c *gin.Context) {
	maker, ok := api.Verified(c, "making a setup")
	if !ok {
		return
	}
	var sent SetupPage
	if !api.ReadBoundedJSON(c, &sent, pageBytes, "That's too long to save.") {
		return
	}
	id, err := h.setups.Create(c.Request.Context(), maker.ID, sent)
	if err != nil {
		refuse(c, err, "The setup wasn't saved. Try again.")
		return
	}
	c.JSON(http.StatusCreated, NewSetup{ID: id})
}

func (h *Handlers) Save(c *gin.Context) {
	var sent SaveSetupRequest
	h.change(c, &sent, func(ctx context.Context, maker, id uuid.UUID) error {
		return h.setups.Save(ctx, maker, id, sent)
	})
}

func (h *Handlers) Add(c *gin.Context) {
	var sent AddToSetupRequest
	h.change(c, &sent, func(ctx context.Context, maker, id uuid.UUID) error {
		return h.setups.Add(ctx, maker, id, sent.Work)
	})
}

func (h *Handlers) Publish(c *gin.Context) {
	var sent SetupPlaceRequest
	h.change(c, &sent, func(ctx context.Context, maker, id uuid.UUID) error {
		return h.setups.Publish(ctx, maker, id, sent.Place)
	})
}

func (h *Handlers) SetPlace(c *gin.Context) {
	var sent SetupPlaceRequest
	h.change(c, &sent, func(ctx context.Context, maker, id uuid.UUID) error {
		return h.setups.SetPlace(ctx, maker, id, sent.Place)
	})
}

func (h *Handlers) Discard(c *gin.Context) { h.change(c, nil, h.setups.Discard) }
func (h *Handlers) Delete(c *gin.Context)  { h.change(c, nil, h.setups.Delete) }
func (h *Handlers) Restore(c *gin.Context) { h.change(c, nil, h.setups.Restore) }

func (h *Handlers) TurnOff(c *gin.Context) {
	var sent SetupsOffRequest
	h.change(c, &sent, func(ctx context.Context, creator, work uuid.UUID) error {
		return h.setups.TurnOff(ctx, creator, work, sent.Off)
	})
}

func (h *Handlers) Hide(c *gin.Context) {
	setup, ok := api.PathID(c, "setup")
	if !ok {
		return
	}
	var sent HideSetupRequest
	h.change(c, &sent, func(ctx context.Context, creator, work uuid.UUID) error {
		return h.setups.Hide(ctx, creator, work, setup, sent.Hidden)
	})
}

// checks the account before the body
func (h *Handlers) change(c *gin.Context, sent any, edit func(ctx context.Context, who, id uuid.UUID) error) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	who, ok := api.Verified(c, "changing a setup")
	if !ok || (sent != nil && !api.ReadBoundedJSON(c, sent, pageBytes, "That's too long to save.")) {
		return
	}
	if err := edit(c.Request.Context(), who.ID, id); err != nil {
		refuse(c, err, "The setup wasn't saved. Try again.")
		return
	}
	c.Status(http.StatusNoContent)
}

func answer(c *gin.Context, found any, err error) {
	if err != nil {
		refuse(c, err, "The setups didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func refuse(c *gin.Context, err error, failed string) {
	var field fieldError
	switch {
	case errors.As(err, &field):
		api.RefuseField(c, http.StatusBadRequest, field.field, field.message)
	case errors.Is(err, ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "No such setup.")
	case errors.Is(err, ErrFrozen):
		api.Refuse(c, http.StatusConflict, "Illarin staff took this setup down, so it can't be changed.")
	case errors.Is(err, ErrFull):
		api.Refuse(c, http.StatusConflict, "A setup holds up to 20 works.")
	case errors.Is(err, ErrWorkNotThere):
		api.Refuse(c, http.StatusUnprocessableEntity, "One of those works isn't public anymore.")
	case errors.Is(err, ErrTooFew):
		api.Refuse(c, http.StatusUnprocessableEntity, "A setup needs a name and at least two public works.")
	default:
		api.Fail(c, err, failed)
	}
}
