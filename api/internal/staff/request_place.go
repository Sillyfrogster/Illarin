package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var (
	workPath    = regexp.MustCompile(`^/a/([0-9a-fA-F-]{36})(?:/|$)`)
	profilePath = regexp.MustCompile(`^/@([A-Za-z0-9._-]+)(?:/|$)`)
	setupPath   = regexp.MustCompile(`^/s/([0-9a-fA-F-]{36})(?:/|$)`)
	postPath    = regexp.MustCompile(`^/blog/([^/]+)/?$`)
	knownHosts  = []string{"illarin.com", "www.illarin.com", "illarin.xyz", "www.illarin.xyz"}
)

// without Work, the public can't open the work now
type foundPlace struct {
	Place
	account *uuid.UUID
	work    *uuid.UUID
}

// nil means the address is not on Illarin
func (s *Service) findPlace(ctx context.Context, q db.DBTX, typed string) (*foundPlace, error) {
	typed = strings.TrimSpace(typed)
	bare := strings.TrimPrefix(strings.TrimPrefix(typed, "https://"), "http://")
	address, err := url.Parse("https://" + bare)
	home, homeErr := url.Parse(s.works.SiteURL())
	if err != nil || homeErr != nil || len(typed) > addressLimit {
		return nil, nil
	}
	if host := strings.ToLower(address.Host); host == "" || (host != home.Host && !slices.Contains(knownHosts, host)) {
		return nil, nil
	}
	link := s.works.SiteURL() + address.EscapedPath()
	if address.RawQuery != "" {
		link += "?" + address.RawQuery
	}
	found := foundPlace{Place: Place{Link: link, State: PlaceStateWaiting}}
	if named := profilePath.FindStringSubmatch(address.Path); named != nil {
		var id uuid.UUID
		var handle string
		err := q.QueryRow(ctx, `select id, username from users where username = lower($1)`, named[1]).Scan(&id, &handle)
		if errors.Is(err, pgx.ErrNoRows) {
			return &found, nil
		}
		found.Profile, found.account = handle, &id
		return &found, wrap("find a profile someone asked about", err)
	}
	if named := postPath.FindStringSubmatch(address.Path); named != nil {
		err := q.QueryRow(ctx, `select author_id from posts where slug = $1`, named[1]).Scan(&found.account)
		if errors.Is(err, pgx.ErrNoRows) {
			err = nil
		}
		return &found, wrap("find a post someone asked about", err)
	}
	if named := setupPath.FindStringSubmatch(address.Path); named != nil {
		id, err := uuid.Parse(named[1])
		if err != nil {
			return &found, nil
		}
		found.Link = s.works.SiteURL() + "/s/" + id.String()
		err = q.QueryRow(ctx, `select maker_id from setups where id = $1`, id).Scan(&found.account)
		if errors.Is(err, pgx.ErrNoRows) {
			err = nil
		}
		return &found, wrap("find a setup someone asked about", err)
	}
	named := workPath.FindStringSubmatch(address.Path)
	if named == nil {
		return &found, nil
	}
	id, err := uuid.Parse(named[1])
	if err != nil {
		return &found, nil
	}
	found.Link = s.works.SiteURL() + "/a/" + id.String()
	err = q.QueryRow(ctx, `select owner_id from works where id = $1`, id).Scan(&found.account)
	if errors.Is(err, pgx.ErrNoRows) {
		return &found, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find a work someone asked about: %w", err)
	}
	work := PlaceWork{ID: id}
	var cover *uuid.UUID
	var public bool
	err = q.QueryRow(ctx, `
		select work.name, work.type, work.is_nsfw, work.cover_media_id, coalesce(creator.username, ''),
		       work.taken_down_at is null and work.deleted_at is null
		  from shown_works work left join users creator on creator.id = work.owner_id
		 where work.id = $1 and work.lifecycle = 'published'
	`, id).Scan(&work.Name, &work.Type, &work.Adult, &cover, &work.Creator, &public)
	if errors.Is(err, pgx.ErrNoRows) {
		return &found, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read a work someone asked about: %w", err)
	}
	found.work = &id
	if public {
		work.Cover = s.coverOf(cover, work.Adult)
		found.Work = &work
	}
	return &found, nil
}

func (s *Service) coverOf(cover *uuid.UUID, adult bool) string {
	if cover == nil {
		return ""
	}
	return s.works.ImageAddress(*cover, "thumb", adult, false)
}

func addPlace(ctx context.Context, tx pgx.Tx, number int, place foundPlace) error {
	var name, kind string
	if place.Work != nil {
		name, kind = place.Work.Name, place.Work.Type
	}
	_, err := tx.Exec(ctx, `
		insert into takedown_places (request, position, link, profile, work_id, work_name, work_type, account_id)
		select $1, count(*) + 1, $2, $3, $4, $5, $6, $7 from takedown_places where request = $1
		on conflict (request, link) do nothing
	`, number, place.Link, place.Profile, place.work, name, kind, place.account)
	return wrap("keep a place in a takedown request", err)
}

func (h *Handlers) FindPlace(c *gin.Context) {
	found, err := h.staff.findPlace(c.Request.Context(), h.staff.pool, c.Query("link"))
	if err != nil {
		api.Fail(c, err, "That link didn't load. Try again.")
		return
	}
	if found == nil {
		c.JSON(http.StatusOK, FoundPlace{})
		return
	}
	c.JSON(http.StatusOK, FoundPlace{Place: &found.Place})
}
