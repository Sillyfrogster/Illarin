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

func (h *Handlers) ListWorks(c *gin.Context) {
	q := api.ReadQuery(c)
	params := ListWorksParams{
		Id:          api.QueryList(q, "id"),
		Type:        api.QueryText[ListWorksParamsType](q, "type"),
		App:         api.QueryText[string](q, "app"),
		Creator:     api.QueryText[string](q, "creator"),
		Q:           api.QueryText[string](q, "q"),
		Tag:         api.QueryList(q, "tag"),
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
	if params.Id != nil {
		for _, one := range *params.Id {
			id, err := uuid.Parse(one)
			if err != nil {
				api.Refuse(c, http.StatusBadRequest, "id must be a work's id")
				return
			}
			f.IDs = append(f.IDs, id)
		}
	}

	if params.Creator != nil {
		creator, err := h.accounts.CreatorListing(c.Request.Context(), strings.ToLower(*params.Creator))
		if errors.Is(err, account.ErrProfileNotFound) {
			api.Refuse(c, http.StatusNotFound, "No such profile.")
			return
		}
		if err != nil {
			api.Fail(c, err, "The profile didn't load. Try again.")
			return
		}
		current, err := api.Current(c)
		if err != nil {
			api.Fail(c, err, "Your account didn't load. Try again.")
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
	if params.Tag != nil {
		f.Tags = *params.Tag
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
		api.Fail(c, err, "The works didn't load. Try again.")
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
	types := make([]BrowseTypeCount, 0, len(found.Types))
	for _, one := range found.Types {
		types = append(types, BrowseTypeCount{Value: one.Value, Count: one.Count})
	}
	c.JSON(http.StatusOK, WorkList{
		App: app, Apps: AppNames(appIDs()),
		Types: types, AllTypes: found.AllTypes, Tags: toAPITagCounts(found.Tags),
		Items: items, Total: found.Total, Suppressed: found.Suppressed,
		NSFWPreference: WorkListNSFWPreference(preference),
		NextCursor:     next, EmptyState: empty,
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

func (h *Handlers) Suggest(c *gin.Context) {
	q := api.ReadQuery(c)
	params := SuggestParams{
		Q:    api.QueryText[string](q, "q"),
		Nsfw: api.QueryText[SuggestParamsNsfw](q, "nsfw"),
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
	found, err := h.works.Suggest(c.Request.Context(), typed, preference)
	if err != nil {
		api.Fail(c, err, "The search didn't work. Try again.")
		return
	}
	creators := make([]SuggestedCreator, 0, len(found.Creators))
	for _, creator := range found.Creators {
		creators = append(creators, SuggestedCreator{
			Handle: creator.Handle, DisplayName: creator.DisplayName,
			AvatarUrl: creator.AvatarURL, Works: creator.Works,
		})
	}
	c.JSON(http.StatusOK, SearchSuggestions{
		Works: ToAPIBrowseWorks(found.Works), Creators: creators, Tags: toAPITagCounts(found.Tags),
	})
}

func toAPITagCounts(found []Count) []WorkTagCount {
	tags := make([]WorkTagCount, 0, len(found))
	for _, tag := range found {
		tags = append(tags, WorkTagCount{Value: tag.Value, Count: tag.Count})
	}
	return tags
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
	c.JSON(http.StatusOK, AppList{Apps: AppNames(appIDs())})
}

func appIDs() []string {
	ids := []string{}
	for _, app := range format.Apps() {
		ids = append(ids, app.ID)
	}
	return ids
}

// ToAPIBrowseWorks writes browse items as the site reads them on a card
func ToAPIBrowseWorks(found []BrowseItem) []BrowseWork {
	items := make([]BrowseWork, 0, len(found))
	for _, item := range found {
		var cover *BrowseCover
		if item.Cover != nil {
			cover = &BrowseCover{
				Url: item.Cover.URL, MovingUrl: item.Cover.MovingURL,
				Width: item.Cover.Width, Height: item.Cover.Height,
			}
			if own := item.Cover.Own; own != nil {
				cover.Own = &OwnCover{Url: own.URL, Width: own.Width, Height: own.Height}
			}
		}
		var ownerState *BrowseWorkOwnerState
		if item.OwnerState != "" {
			value := BrowseWorkOwnerState(item.OwnerState)
			ownerState = &value
		}
		items = append(items, BrowseWork{
			Apps: item.Apps,
			Id:   item.ID, Name: item.Name, Blurb: item.Blurb, Creator: item.Creator, CreatorStyle: item.NameStyle,
			Type: BrowseWorkType(item.Type), IsNsfw: item.IsNSFW, Cover: cover, Photos: item.Photos,
			Tags:          toAPITags(item.Tags),
			OwnerState:    ownerState,
			Takedown:      toAPITakedown(item.Takedown),
			DownloadCount: item.Downloads,
		})
	}
	return items
}
