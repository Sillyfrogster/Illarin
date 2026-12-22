package page

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const tagSuggestionLimit = 8

func (h *Handlers) ListWorks(c *gin.Context) {
	q := api.ReadQuery(c)
	aliasBrowseQuery(q)
	params := ListWorksParams{
		Type:        api.QueryText[ListWorksParamsType](q, "type"),
		App:         api.QueryText[string](q, "app"),
		Creator:     api.QueryText[string](q, "creator"),
		Q:           api.QueryText[string](q, "q"),
		Facet:       api.QueryList(q, "facet"),
		Nsfw:        api.QueryText[ListWorksParamsNsfw](q, "nsfw"),
		Sort:        api.QueryText[ListWorksParamsSort](q, "sort"),
		Limit:       api.QueryNumber(q, "limit"),
		Before:      api.QueryTime(q, "before"),
		BeforeId:    api.QueryID(q, "beforeId"),
		BeforeCount: api.QueryNumber(q, "beforeCount"),
		RankedOn:    api.QueryTime(q, "rankedOn"),
	}
	if q.Refused(c) {
		return
	}
	f := ListFilter{}

	if params.Creator != nil {
		creator, err := h.accounts.CreatorListing(c.Request.Context(), strings.ToLower(*params.Creator))
		if errors.Is(err, account.ErrProfileNotFound) {
			api.Refuse(c, http.StatusNotFound, "No such profile.")
			return
		}
		if err != nil {
			api.Refuse(c, http.StatusInternalServerError, "Could not read the profile.")
			return
		}
		current, err := api.Current(c)
		if err != nil {
			api.Refuse(c, http.StatusInternalServerError, "Could not read the signed-in account.")
			return
		}
		f.Profile = &ProfileListingScope{CreatorID: creator.ID}
		if current != nil {
			f.Profile.ViewerID = &current.ID
		}
	}

	if params.Type != nil {
		f.Type = string(*params.Type)
	}
	if params.Q != nil {
		f.Query = *params.Q
	}
	if params.Facet != nil {
		f.Facets = parseFacets(*params.Facet)
	}
	if params.Sort != nil {
		f.Sort = string(*params.Sort)
	}
	if params.Limit != nil {
		f.Limit = *params.Limit
	}

	before, ok := cursorFrom(params)
	if !ok {
		api.Refuse(c, http.StatusBadRequest, "before and beforeId belong together, send both or neither")
		return
	}
	f.Before = before

	var requested *string
	if params.Nsfw != nil {
		value := string(*params.Nsfw)
		requested = &value
	}
	preference, ok := ReaderNSFWPreference(c, h.accounts, requested)
	if !ok {
		return
	}
	var app *string
	if f.Profile == nil {
		if app, ok = ReaderApp(c, h.accounts, params.App); !ok {
			return
		}
	} else if params.App != nil && account.ValidApp(*params.App) {
		app = params.App
	}
	if app != nil && *app != account.AppAny {
		f.App = *app
	}
	found, err := h.works.Browse(c.Request.Context(), f, preference)
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "could not list works")
		return
	}

	items := ToAPIBrowseWorks(found.Items)
	var next *BrowseCursor
	if found.Next != nil {
		next = &BrowseCursor{Before: found.Next.PublishedAt, BeforeId: found.Next.ID, BeforeCount: found.Next.Count}
		if !found.Next.RankedOn.IsZero() {
			rankedOn := found.Next.RankedOn.Format(time.DateOnly)
			next.RankedOn = &rankedOn
		}
	}
	var empty *WorkListEmptyState
	if found.EmptyState != "" {
		value := WorkListEmptyState(found.EmptyState)
		empty = &value
	}
	apps := make([]BrowseOption, 0, len(found.Apps))
	for _, option := range found.Apps {
		apps = append(apps, BrowseOption{
			Value: option.Value, Label: option.Label, Count: option.Count, Selected: option.Selected,
		})
	}
	types := make([]BrowseTypeCount, 0, len(found.Types))
	for _, option := range found.Types {
		types = append(types, BrowseTypeCount{Value: option.Value, Count: option.Count})
	}
	facets := make([]BrowseFacet, 0, len(found.Facets))
	for _, group := range found.Facets {
		options := make([]BrowseOption, 0, len(group.Options))
		for _, option := range group.Options {
			options = append(options, BrowseOption{
				Value: option.Value, Label: option.Label, Count: option.Count, Selected: option.Selected,
			})
		}
		facets = append(facets, BrowseFacet{Key: group.Key, Label: group.Label, Options: options})
	}
	c.JSON(http.StatusOK, WorkList{
		App:   app,
		Types: types, AllTypes: found.AllTypes,
		Items: items, Total: found.Total, Suppressed: found.Suppressed,
		NSFWPreference: WorkListNSFWPreference(preference),
		NextCursor:     next, Apps: apps, Facets: facets, EmptyState: empty,
	})
}

func cursorFrom(params ListWorksParams) (*Cursor, bool) {
	switch {
	case params.Before == nil && params.BeforeId == nil:
		return nil, true
	case params.Before == nil || params.BeforeId == nil:
		return nil, false
	}
	cursor := &Cursor{PublishedAt: *params.Before, ID: uuid.UUID(*params.BeforeId)}
	if params.BeforeCount != nil {
		cursor.Count = *params.BeforeCount
	}
	if params.RankedOn != nil {
		cursor.RankedOn = *params.RankedOn
	}
	return cursor, true
}

func parseFacets(raw []string) []FacetSelection {
	out := make([]FacetSelection, 0, len(raw))
	for _, pair := range raw {
		key, value, split := strings.Cut(pair, "=")
		if !split {
			continue
		}
		out = append(out, FacetSelection{Key: key, Value: value})
	}
	return out
}

// SuggestTags answers the search field's tag suggestions under the reader's adult content setting
func (h *Handlers) SuggestTags(c *gin.Context) {
	q := api.ReadQuery(c)
	params := SuggestTagsParams{
		Q:    api.QueryText[string](q, "q"),
		Nsfw: api.QueryText[SuggestTagsParamsNsfw](q, "nsfw"),
	}
	if q.Refused(c) {
		return
	}
	var requested *string
	if params.Nsfw != nil {
		value := string(*params.Nsfw)
		requested = &value
	}
	preference, ok := ReaderNSFWPreference(c, h.accounts, requested)
	if !ok {
		return
	}
	typed := ""
	if params.Q != nil {
		typed = *params.Q
	}
	found, err := h.works.SuggestTags(c.Request.Context(), typed, preference, tagSuggestionLimit)
	if err != nil {
		api.Refuse(c, http.StatusInternalServerError, "could not suggest tags")
		return
	}
	tags := make([]WorkTagSuggestion, 0, len(found))
	for _, tag := range found {
		tags = append(tags, WorkTagSuggestion{Value: tag.Value, Count: tag.Count})
	}
	c.JSON(http.StatusOK, WorkTagSuggestionList{Tags: tags})
}

func toAPITags(found []DetailTag) []WorkTag {
	tags := make([]WorkTag, 0, len(found))
	for _, tag := range found {
		tags = append(tags, WorkTag{Label: tag.Label, Value: tag.Value})
	}
	return tags
}

// ListApps lists the apps a reader can pick as theirs
func (h *Handlers) ListApps(c *gin.Context) {
	ids := make([]string, 0, len(format.Apps()))
	for _, app := range format.Apps() {
		ids = append(ids, app.ID)
	}
	c.JSON(http.StatusOK, AppList{Apps: AppNames(ids)})
}

// ToAPIBrowseWorks writes browse items as the site reads them on a card
func ToAPIBrowseWorks(found []BrowseItem) []BrowseWork {
	items := make([]BrowseWork, 0, len(found))
	for _, item := range found {
		var cover *BrowseCover
		if item.Cover != nil {
			cover = &BrowseCover{
				Url: item.Cover.URL, Width: item.Cover.Width, Height: item.Cover.Height,
			}
		}
		var ownerState *BrowseWorkOwnerState
		if item.OwnerState != "" {
			value := BrowseWorkOwnerState(item.OwnerState)
			ownerState = &value
		}
		items = append(items, BrowseWork{
			Apps: item.Apps,
			Id:   item.ID, Name: item.Name, Blurb: item.Blurb, Creator: item.Creator,
			Type: BrowseWorkType(item.Type), IsNsfw: item.IsNSFW, Cover: cover,
			Tags:       toAPITags(item.Tags),
			OwnerState: ownerState,
			Takedown:   toAPITakedown(item.Takedown),
			ViewCount:  item.Views, DownloadCount: item.Downloads,
		})
	}
	return items
}
