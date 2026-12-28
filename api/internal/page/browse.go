package page

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/support"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ListFilter holds App as a registry app id, or empty for every app
type ListFilter struct {
	IDs     []uuid.UUID
	Type    string
	Profile *ProfileListingScope
	App     string
	Tags    []string
	Query   string
	Sort    string
	Limit   int
	Before  *Cursor
}

type ProfileListingScope struct {
	CreatorID uuid.UUID
	ViewerID  *uuid.UUID
}

// Cursor marks the last work shown by its activity count, first publication time and id, and the ranking day it was counted on
type Cursor struct {
	Count       int
	PublishedAt time.Time
	ID          uuid.UUID
	RankedOn    time.Time
}

type Cover struct {
	URL       string
	Own       *Cover
	MovingURL string
	Width     int
	Height    int
}

// Takedown is what the owner of a taken-down work reads, which never names the staff member who acted
type Takedown struct {
	Reason string
	At     time.Time
	Step   TakedownStep
}

type BrowseItem struct {
	Apps       []string
	ID         uuid.UUID
	Name       string
	Blurb      string
	Creator    string
	NameStyle  support.NameStyle
	Type       string
	IsNSFW     *bool
	Tags       []DetailTag
	OwnerState string
	Cover      *Cover
	Photos     []ThemePhoto
	Takedown   *Takedown
	Downloads  int
}

type BrowsePage struct {
	Items      []BrowseItem
	Total      int
	Suppressed int
	Next       *Cursor
	EmptyState string
	Types      []Count
	AllTypes   int
	Tags       []Count
}

type Count struct {
	Value string
	Count int
}

type CreatorSuggestion struct {
	Handle      string
	DisplayName string
	AvatarURL   string
	Works       int
}

type Suggestions struct {
	Works    []BrowseItem
	Creators []CreatorSuggestion
	Tags     []Count
}

const (
	suggestedWorks    = 5
	suggestedCreators = 4
	suggestedTags     = 6
	countedTags       = 40
)

// beginSearch plans each search anew, since one plan for every mix of filters is far slower
func (s *Service) beginSearch(ctx context.Context) (pgx.Tx, error) {
	tx, err := s.works.BeginReadSnapshot(ctx)
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `set local plan_cache_mode = force_custom_plan`); err != nil {
		tx.Rollback(ctx)
		return nil, fmt.Errorf("plan each search on its own: %w", err)
	}
	return tx, nil
}

// saidElsewhere lists tags that repeat a choice Browse already has: a kind, an app or adult work
func saidElsewhere() []string {
	words := []string{"nsfw", "sfw", "adult"}
	for _, workType := range part.Types() {
		words = append(words, workType, workType+"s")
	}
	for _, app := range format.Apps() {
		words = append(words, app.ID)
	}
	return words
}

// Browse lists one page of works, and counts what matches only for the first page of a search
func (s *Service) Browse(
	ctx context.Context,
	f ListFilter,
	preference work.NSFWPreference,
) (BrowsePage, error) {
	if f.Limit <= 0 || f.Limit > 24 {
		f.Limit = 24
	}
	if preference != work.NSFWHidden && preference != work.NSFWShown {
		preference = work.NSFWBlurred
	}
	tx, err := s.beginSearch(ctx)
	if err != nil {
		return BrowsePage{}, err
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	search := parseBrowseQuery(f.Query)
	for _, tag := range f.Tags {
		if tag = normalizeBrowseText(tag); tag != "" {
			search.Tags = append(search.Tags, tag)
		}
	}
	if f.Sort == "" && len(search.Words) > 0 {
		f.Sort = "match"
	}
	creatorID, ownProfile := profileListingValues(f.Profile)
	chosen, _ := format.AppByID(f.App)
	params := db.BrowseWorksParams{
		Type: f.Type, NsfwPreference: string(preference),
		CreatorID:  uuidToNullable(creatorID),
		OwnProfile: ownProfile, Ids: uuidsToPgtype(f.IDs),
		SearchText: strings.Join(search.Words, " "), SearchWords: search.Words,
		Author: search.Author, Tags: search.Tags,
		App: f.App, Formats: chosen.Reads, FileOnly: slices.AppendSeq([]string{}, maps.Keys(chosen.FileOnly)),
		Sort: f.Sort, PageSize: int32(f.Limit + 1),
	}
	if f.Before != nil {
		params.BeforeCount = int32(f.Before.Count)
		params.Before = timeToNullable(&f.Before.PublishedAt)
		params.BeforeID = uuidToPgtype(f.Before.ID)
		params.RankedOn = pgtype.Date{Time: f.Before.RankedOn, Valid: !f.Before.RankedOn.IsZero()}
	}
	rows, err := queries.BrowseWorks(ctx, params)
	if err != nil {
		return BrowsePage{}, fmt.Errorf("browse works: %w", err)
	}

	page := BrowsePage{Items: make([]BrowseItem, 0, min(len(rows), f.Limit))}
	for _, row := range rows[:min(len(rows), f.Limit)] {
		page.Items = append(page.Items, s.browseItem(row, ownProfile, preference))
	}
	if err := s.addPictures(ctx, tx, page.Items, preference); err != nil {
		return BrowsePage{}, err
	}
	if len(rows) > f.Limit && len(page.Items) > 0 {
		last := rows[f.Limit-1]
		page.Next = &Cursor{
			Count: int(last.Activity), PublishedAt: timeFromPgtype(last.PublishedAt),
			ID: uuidFromPgtype(last.ID), RankedOn: last.RankedOn.Time,
		}
	}
	if f.Before != nil || len(f.IDs) > 0 {
		return page, nil
	}

	counts, err := queries.BrowseCounts(ctx, db.BrowseCountsParams{
		Type: params.Type, NsfwPreference: params.NsfwPreference,
		CreatorID: params.CreatorID, OwnProfile: params.OwnProfile,
		SearchWords: params.SearchWords, Author: params.Author, Tags: params.Tags,
		App: params.App, Formats: params.Formats, FileOnly: params.FileOnly, TagLimit: countedTags,
		SaidElsewhere: saidElsewhere(),
	})
	if err != nil {
		return BrowsePage{}, fmt.Errorf("count browse works: %w", err)
	}
	byType := map[string]int{}
	for _, row := range counts {
		switch row.Counted {
		case "type":
			byType[row.Value] = int(row.Works)
			page.AllTypes += int(row.Works)
		case "suppressed":
			page.Suppressed = int(row.Works)
		case "tag":
			page.Tags = append(page.Tags, Count{Value: row.Value, Count: int(row.Works)})
		}
	}
	page.Total = page.AllTypes
	if f.Type != "" {
		page.Total = byType[f.Type]
	}
	for _, workType := range s.typesInView(f.App) {
		page.Types = append(page.Types, Count{Value: workType, Count: byType[workType]})
	}
	if page.Total == 0 {
		switch {
		case page.Suppressed > 0:
			page.EmptyState = "suppressed"
		case f.Type == "" && f.App == "" && len(search.Words) == 0 && search.Author == "" && len(search.Tags) == 0:
			page.EmptyState = "nothing_published"
		default:
			page.EmptyState = "no_matches"
		}
	}
	return page, nil
}

func (s *Service) Suggest(ctx context.Context, typed string, preference work.NSFWPreference) (Suggestions, error) {
	found := Suggestions{}
	typed = normalizeBrowseText(typed)
	if typed == "" {
		return found, nil
	}
	tx, err := s.beginSearch(ctx)
	if err != nil {
		return found, err
	}
	defer tx.Rollback(ctx)
	queries := db.New(tx)
	works, err := queries.BrowseWorks(ctx, db.BrowseWorksParams{
		NsfwPreference: string(preference), Sort: "match", PageSize: suggestedWorks,
		SearchText: typed, SearchWords: strings.Fields(typed),
	})
	if err != nil {
		return found, fmt.Errorf("suggest works: %w", err)
	}
	for _, row := range works {
		found.Works = append(found.Works, s.browseItem(row, false, preference))
	}
	if err := s.addPictures(ctx, tx, found.Works, preference); err != nil {
		return found, err
	}
	creators, err := queries.SuggestCreators(ctx, db.SuggestCreatorsParams{
		NsfwPreference: string(preference), Typed: typed, PageSize: suggestedCreators,
	})
	if err != nil {
		return found, fmt.Errorf("suggest creators: %w", err)
	}
	for _, row := range creators {
		creator := CreatorSuggestion{Handle: row.Username, DisplayName: row.DisplayName, Works: int(row.Works)}
		if row.AvatarID.Valid {
			creator.AvatarURL = account.PictureURL(account.Avatar, uuidFromPgtype(row.AvatarID), media.ImageSizeVersion)
		}
		found.Creators = append(found.Creators, creator)
	}
	tags, err := queries.SuggestTags(ctx, db.SuggestTagsParams{
		NsfwPreference: string(preference), Typed: typed, PageSize: suggestedTags,
	})
	if err != nil {
		return found, fmt.Errorf("suggest tags: %w", err)
	}
	for _, row := range tags {
		found.Tags = append(found.Tags, Count{Value: row.Tag, Count: int(row.Works)})
	}
	return found, nil
}

// Featured lists the works a creator chose to show first, in their order, under the reader's adult content setting
func (s *Service) Featured(ctx context.Context, creatorID uuid.UUID, preference work.NSFWPreference) ([]BrowseItem, error) {
	rows, err := db.New(s.pool).FeaturedWorks(ctx, db.FeaturedWorksParams{
		CreatorID: uuidToPgtype(creatorID), NsfwPreference: string(preference),
	})
	if err != nil {
		return nil, fmt.Errorf("read featured works: %w", err)
	}
	items := make([]BrowseItem, 0, len(rows))
	for _, row := range rows {
		items = append(items, s.browseItem(db.BrowseWorksRow(row), false, preference))
	}
	return items, s.addPictures(ctx, s.pool, items, preference)
}

func (s *Service) Recommendations(ctx context.Context, creatorID uuid.UUID, preference work.NSFWPreference) ([]BrowseItem, int, error) {
	rows, err := db.New(s.pool).RecommendedWorks(ctx, uuidToPgtype(creatorID))
	if err != nil {
		return nil, 0, fmt.Errorf("read recommendations: %w", err)
	}
	items := make([]BrowseItem, 0, len(rows))
	for _, row := range rows {
		if preference == work.NSFWHidden && (!row.IsNsfw.Valid || row.IsNsfw.Bool) {
			continue
		}
		items = append(items, s.browseItem(db.BrowseWorksRow(row), false, preference))
	}
	return items, len(rows), s.addPictures(ctx, s.pool, items, preference)
}

func (s *Service) browseItem(row db.BrowseWorksRow, ownProfile bool, preference work.NSFWPreference) BrowseItem {
	draft := work.Lifecycle(row.Lifecycle) == work.LifecycleDraft
	item := BrowseItem{
		ID: uuidFromPgtype(row.ID), Name: row.Name, Blurb: row.Blurb, Creator: row.Creator,
		NameStyle: support.NameStyle(row.CreatorStyle),
		Type:      row.Type, IsNSFW: boolFromPgtype(row.IsNsfw),
		Tags:      detailTags(row.Tags),
		Apps:      format.AppsOpening(row.Formats, row.HasPrivatePrompts),
		Downloads: int(row.DownloadCount),
	}
	if ownProfile {
		switch {
		case draft:
			item.OwnerState = "draft"
		case row.TakenDownAt.Valid:
			item.OwnerState = "taken_down"
			item.Takedown = &Takedown{
				Reason: row.TakenDownReason.String,
				At:     row.TakenDownAt.Time,
			}
		case row.Visibility == "unlisted":
			item.OwnerState = "unlisted"
		}
	}
	if row.CoverID.Valid && row.CoverWidth.Valid && row.CoverHeight.Valid {
		flagged := item.IsNSFW != nil && *item.IsNSFW
		url := s.works.ImageAddress(
			uuidFromPgtype(row.CoverID), "grid", preference != work.NSFWShown && flagged, draft,
		)
		own := Cover{URL: url, Width: int(row.CoverWidth.Int32), Height: int(row.CoverHeight.Int32)}
		item.Cover = &Cover{URL: url, Own: &own, Width: own.Width, Height: own.Height}
	}
	return item
}

func (s *Service) typesInView(app string) []string {
	for _, known := range format.Apps() {
		if known.ID == app {
			return s.reg.TypesRead(known)
		}
	}
	return slices.Sorted(slices.Values(part.Types()))
}

func profileListingValues(scope *ProfileListingScope) (*uuid.UUID, bool) {
	if scope == nil {
		return nil, false
	}
	ownedByViewer := scope.ViewerID != nil && *scope.ViewerID == scope.CreatorID
	return &scope.CreatorID, ownedByViewer
}

type browseQuery struct {
	Words  []string
	Author string
	Tags   []string
}

func parseBrowseQuery(raw string) browseQuery {
	parsed := browseQuery{Words: []string{}, Tags: []string{}}
	for _, token := range browseTokens(raw) {
		lower := normalizeBrowseText(token)
		switch {
		case strings.HasPrefix(lower, "tag:") && len(lower) > len("tag:"):
			parsed.Tags = append(parsed.Tags, normalizeBrowseText(token[len("tag:"):]))
		case strings.HasPrefix(lower, "author:") && len(lower) > len("author:"):
			if parsed.Author == "" {
				parsed.Author = normalizeBrowseText(token[len("author:"):])
			}
		default:
			parsed.Words = append(parsed.Words, lower)
		}
	}
	return parsed
}

func browseTokens(raw string) []string {
	var tokens []string
	var token strings.Builder
	quoted := false
	for _, char := range raw {
		switch {
		case char == '"':
			quoted = !quoted
		case !quoted && (char == ' ' || char == '\t' || char == '\n' || char == '\r'):
			if token.Len() > 0 {
				tokens = append(tokens, token.String())
				token.Reset()
			}
		default:
			token.WriteRune(char)
		}
	}
	if token.Len() > 0 {
		tokens = append(tokens, token.String())
	}
	return tokens
}

func normalizeBrowseText(value string) string {
	return strings.ToLower(strings.TrimSpace(value))
}
