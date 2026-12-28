package notify

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
)

const (
	DefaultPageSize = 20
	MaxPageSize     = 50
)

var ErrPageSize = errors.New("a page holds between 1 and 50 notifications")

// Entry is one notification in an account's inbox.
type Entry struct {
	ID        uuid.UUID
	Type      Type
	Work      *uuid.UUID
	WorkType  string
	Post      *Post
	Setup     *Setup
	Cover     string
	By        *Person
	Review    string
	Words     Words
	Count     int
	CreatedAt time.Time
	ReadAt    *time.Time
}

type Post struct {
	Slug    string
	Title   string
	Picture string
}

type Setup struct {
	ID   uuid.UUID
	Name string
}

type Person struct {
	Handle  string
	Name    string
	Picture string
}

// Cursor is the last entry on the previous page.
type Cursor struct {
	Before   time.Time
	BeforeID uuid.UUID
}

type Page struct {
	Entries []Entry
	Next    *Cursor
}

const (
	shownEntries = `inbox_entries entry left join shown_works subject on subject.id = entry.work_id`
	// $2 is the account's adult content setting, which never hides news about its own works
	allowsAdult = `($2::text <> 'hidden' or not coalesce(subject.is_nsfw, false) or subject.owner_id = entry.account_id)`
)

// Inbox lists an account's visible entries newest first, starting after the cursor when there is one.
func (s *Service) Inbox(
	ctx context.Context, reader uuid.UUID, preference work.NSFWPreference, after *Cursor, limit int,
) (Page, error) {
	if limit < 1 || limit > MaxPageSize {
		return Page{}, ErrPageSize
	}
	var before *time.Time
	var beforeID *uuid.UUID
	if after != nil {
		before, beforeID = &after.Before, &after.BeforeID
	}
	rows, err := s.pool.Query(ctx, `
		select entry.id, entry.type, entry.work_id, entry.words, entry.update_count, entry.created_at, entry.read_at,
		       coalesce(subject.type, ''), coalesce(display.media_id, cover.id), coalesce(subject.is_nsfw, false),
		       coalesce(person.username, ''), coalesce(profile.display_name, ''), portrait.id,
		       coalesce(recommendation.review, ''), coalesce(post.slug, ''), coalesce(edition.title, ''), header.id,
		       entry.setup_id, coalesce(setup.name, '')
		  from `+shownEntries+`
		  left join work_media cover on cover.id = subject.cover_media_id and cover.blob_id is not null
		  left join display_covers display on display.version_id = subject.version_id and display.shown
		  left join users person on person.id = coalesce(entry.by_id, case when entry.type = 'work_published' then subject.owner_id end)
		  left join public_profiles profile on profile.user_id = person.id
		  left join profile_media portrait on portrait.id = profile.avatar_media_id and portrait.blob_id is not null
		  left join posts post on post.id = entry.post_id
		  left join post_revisions edition on edition.id = post.public_revision_id
		  left join post_media header on header.id = edition.header_media_id and header.blob_id is not null
		  left join setup_pages setup on setup.setup_id = entry.setup_id and setup.live
		  left join profile_recommendations recommendation
		         on recommendation.user_id = entry.by_id and recommendation.work_id = entry.work_id
		 where entry.account_id = $1 and `+allowsAdult+`
		   and ($3::timestamptz is null or (entry.created_at, entry.id) < ($3, $4::uuid))
		 order by entry.created_at desc, entry.id desc
		 limit $5
	`, reader, preference, before, beforeID, limit+1)
	if err != nil {
		return Page{}, fmt.Errorf("list the inbox: %w", err)
	}
	defer rows.Close()
	page := Page{Entries: make([]Entry, 0, limit)}
	for rows.Next() {
		var entry Entry
		var person Person
		var post Post
		var cover, portrait, header *uuid.UUID
		var adult bool
		var setup *uuid.UUID
		var setupName string
		if err := rows.Scan(
			&entry.ID, &entry.Type, &entry.Work, &entry.Words, &entry.Count, &entry.CreatedAt, &entry.ReadAt,
			&entry.WorkType, &cover, &adult, &person.Handle, &person.Name, &portrait, &entry.Review,
			&post.Slug, &post.Title, &header, &setup, &setupName,
		); err != nil {
			return Page{}, fmt.Errorf("read an inbox entry: %w", err)
		}
		if cover != nil {
			entry.Cover = s.works.ImageAddress(*cover, "thumb", adult && preference != work.NSFWShown, false)
		}
		if portrait != nil {
			person.Picture = account.PictureURL(account.Avatar, *portrait, media.ImageSizeVersion)
		}
		if header != nil {
			post.Picture = fmt.Sprintf("/media/%s/grid/%d", *header, media.ImageSizeVersion)
		}
		if post.Slug != "" {
			entry.Post = &post
		}
		if setup != nil {
			entry.Setup = &Setup{ID: *setup, Name: setupName}
		}
		if person.Handle != "" {
			entry.By = &person
		}
		page.Entries = append(page.Entries, entry)
	}
	if err := rows.Err(); err != nil {
		return Page{}, fmt.Errorf("list the inbox: %w", err)
	}
	if len(page.Entries) > limit {
		page.Entries = page.Entries[:limit]
		last := page.Entries[limit-1]
		page.Next = &Cursor{Before: last.CreatedAt, BeforeID: last.ID}
	}
	return page, nil
}

// one creator's new works count once, one setup's works count once
func (s *Service) Unread(ctx context.Context, reader uuid.UUID, preference work.NSFWPreference) (int, error) {
	var count int
	if err := s.pool.QueryRow(ctx, `
		select count(distinct case entry.type when 'work_published' then subject.owner_id when 'work_in_setup' then entry.setup_id else entry.id end)
		  from `+shownEntries+`
		 where entry.account_id = $1 and entry.read_at is null and `+allowsAdult+`
	`, reader, preference).Scan(&count); err != nil {
		return 0, fmt.Errorf("count unread notifications: %w", err)
	}
	return count, nil
}

// MarkAllRead marks every entry the account has as read.
func (s *Service) MarkAllRead(ctx context.Context, reader uuid.UUID) error {
	if _, err := s.pool.Exec(ctx, `
		update inbox_entries set read_at = now() where account_id = $1 and read_at is null
	`, reader); err != nil {
		return fmt.Errorf("mark every notification read: %w", err)
	}
	return nil
}

// Remove takes one entry out of the account's inbox and reports whether the account had it.
func (s *Service) Remove(ctx context.Context, account, id uuid.UUID) (bool, error) {
	tag, err := s.pool.Exec(ctx, `delete from inbox_entries where id = $1 and account_id = $2`, id, account)
	if err != nil {
		return false, fmt.Errorf("remove a notification: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// Clear takes every entry the account can see out of its inbox.
func (s *Service) Clear(ctx context.Context, reader uuid.UUID) error {
	if _, err := s.pool.Exec(ctx, `delete from inbox_entries where account_id = $1`, reader); err != nil {
		return fmt.Errorf("clear the inbox: %w", err)
	}
	return nil
}
