package failure

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/limit"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const pageFailuresPerHour = 60

// digests are what Next.js shows a visitor in place of the error itself
var digests = regexp.MustCompile(`^[0-9]{4,12}(@E[0-9]{1,5})?$`)

type Handlers struct {
	failures *Service
	limits   *limit.Service
}

func NewHandlers(failures *Service, limits *limit.Service) *Handlers {
	return &Handlers{failures: failures, limits: limits}
}

func Register(routes api.Routes, h *Handlers) {
	d := routes.Deadlines
	routes.Handle(http.MethodPost, "/v1/failures", d.JSON, h.pageFailed)
	routes.Handle(http.MethodGet, "/v1/staff/errors", d.JSON, h.list)
	routes.Handle(http.MethodPut, "/v1/staff/errors/:id/fixed", d.JSON, h.fix)
}

func (s *Service) List(ctx context.Context, fixed bool, find string) (Failures, error) {
	var found Failures
	if err := s.pool.QueryRow(ctx, `
		select (count(*) filter (where fixed_at is null))::int, (count(*) filter (where fixed_at is not null))::int from failures
	`).Scan(&found.Open, &found.Fixed); err != nil {
		return Failures{}, fmt.Errorf("count the failures: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		select one.id, one.what, one.place, one.page, one.why, one.first_at, one.last_at, one.fixed_at is not null,
		       array(select code from failure_codes where failure_id = one.id
		              group by code order by (code = upper($2)) desc, max(at) desc limit 5),
		       array(select count(code.at)::int from generate_series(29, 0, -1) back
		              left join failure_codes code on code.failure_id = one.id
		               and code.at > now() - (back + 1) * interval '1 day' and code.at <= now() - back * interval '1 day'
		              group by back order by back desc)
		  from failures one
		 where case when $2 = '' then (one.fixed_at is not null) = $1
		            else strpos(lower(concat_ws(' ', one.what, one.place, one.page, one.why)), lower($2)) > 0
		                 or exists (select from failure_codes where failure_id = one.id and code = upper($2)) end
		 order by one.last_at desc limit $3
	`, fixed, find, listed)
	if err != nil {
		return Failures{}, fmt.Errorf("list the failures: %w", err)
	}
	found.Failures, err = pgx.CollectRows(rows, pgx.RowToStructByPos[Failure])
	if err != nil {
		return Failures{}, fmt.Errorf("list the failures: %w", err)
	}
	return found, nil
}

func (s *Service) Fix(ctx context.Context, id uuid.UUID) error {
	fixed, err := s.pool.Exec(ctx, `update failures set fixed_at = now() where id = $1`, id)
	if err != nil {
		return fmt.Errorf("mark a failure as fixed: %w", err)
	}
	if fixed.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (h *Handlers) list(c *gin.Context) {
	if _, ok := api.Admin(c, "read what broke"); !ok {
		return
	}
	find := strings.TrimPrefix(strings.TrimSpace(c.Query("find")), "Error ")
	found, err := h.failures.List(c.Request.Context(), c.Query("show") == "fixed", strings.TrimSuffix(find, "."))
	if err != nil {
		api.Fail(c, err, "The errors didn't load. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}

func (h *Handlers) fix(c *gin.Context) {
	if _, ok := api.Admin(c, "mark an error as fixed"); !ok {
		return
	}
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	err := h.failures.Fix(c.Request.Context(), id)
	switch {
	case err == nil:
		c.Status(http.StatusNoContent)
	case errors.Is(err, ErrNotFound):
		api.Refuse(c, http.StatusNotFound, "That error is gone.")
	default:
		api.Fail(c, err, "That wasn't marked as fixed. Try again.")
	}
}

// pageFailed keeps what broke while a page was being drawn, which only the site can see
func (h *Handlers) pageFailed(c *gin.Context) {
	if err := h.limits.Take(
		c.Request.Context(), "page-failures", api.RequestSource(c), pageFailuresPerHour, time.Hour,
	); err != nil {
		limit.Refuse(c, err, "Too many tries.")
		return
	}
	var sent PageFailureRequest
	if err := api.DecodeOneJSON(c.Request.Body, &sent); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send what broke as JSON.")
		return
	}
	code := newCode()
	if digests.MatchString(sent.Digest) {
		code = sent.Digest
	}
	kept := h.failures.keep(c.Request.Context(), failure{
		what: "A page didn't load.", place: "Site page", page: pagePath(sent.Page), why: clean(sent.Why), onSite: true,
	}, code)
	c.JSON(http.StatusOK, PageFailureCode{Code: kept})
}
