package download

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type heldWork struct {
	id      uuid.UUID
	details json.RawMessage
}

type copiedPage struct {
	Work  json.RawMessage          `json:"work"`
	Look  json.RawMessage          `json:"look"`
	Parts map[string]part.WorkPart `json:"parts"`
}

// accountDetails leaves out password hashes, tokens and the two-step key
const accountDetails = `
	select jsonb_build_object(
		'handle', person.username, 'email', person.email, 'emailVerifiedAt', person.email_verified_at,
		'createdAt', person.created_at, 'role', person.role,
		'preferences', jsonb_build_object('app', person.app_preference, 'adultWorks', person.nsfw_preference),
		'twoStepSince', person.two_step_since, 'saidAdultAt', person.adult_since,
		'discord', (select jsonb_agg(jsonb_build_object('id', subject, 'email', provider_email, 'connectedAt', created_at))
			from oauth_identities where user_id = person.id),
		'signedInDevices', (select jsonb_agg(jsonb_build_object('device', device, 'signedInAt', created_at, 'lastUsedAt', last_used_at) order by created_at)
			from sessions where user_id = person.id and expires_at > now()),
		'linkedApps', (select jsonb_agg(jsonb_build_object('app', app_name, 'name', name, 'permissions', permissions,
				'linkedAt', connected_at, 'lastSeenAt', last_seen_at, 'removedAt', revoked_at) order by connected_at)
			from connected_apps where user_id = person.id),
		'profile', (select to_jsonb(shown) - 'user_id' - 'avatar_media_id' - 'banner_media_id' from public_profiles shown where shown.user_id = person.id),
		'profileLinks', (select jsonb_agg(jsonb_build_object('label', label, 'url', url) order by position)
			from public_profile_links where user_id = person.id),
		'recommendations', (select jsonb_agg(jsonb_build_object('work', made.name, 'review', review, 'at', given.created_at) order by given.created_at)
			from profile_recommendations given join shown_works made on made.id = given.work_id where given.user_id = person.id),
		'followedCreators', (select jsonb_agg(jsonb_build_object('handle', creator.username, 'since', followed.created_at) order by followed.created_at)
			from creator_follows followed join users creator on creator.id = followed.creator_id where followed.account_id = person.id),
		'followedWorks', (select jsonb_agg(jsonb_build_object('name', made.name, 'state', followed.state, 'since', followed.set_at) order by followed.set_at)
			from work_follows followed join shown_works made on made.id = followed.work_id where followed.account_id = person.id),
		'setups', (select jsonb_agg(jsonb_build_object('name', page.name, 'note', page.note, 'place', made.place, 'published', page.live,
				'createdAt', made.created_at, 'deletedAt', made.deleted_at,
				'works', (select jsonb_agg(jsonb_build_object('name', work_name, 'words', words) order by position)
					from setup_items where setup_id = made.id and live = page.live)) order by made.created_at, page.live)
			from setups made join setup_pages page on page.setup_id = made.id
			 where made.maker_id = person.id and (not page.live or setup_has_edits(made.id))),
		'savedStyles', (select jsonb_agg(jsonb_build_object('name', name, 'style', style, 'forNewUploads', for_new, 'savedAt', created_at) order by created_at)
			from saved_styles where user_id = person.id),
		'support', jsonb_build_object('nameStyle', person.name_style, 'named', person.named_as_supporter,
			'given', (select jsonb_agg(jsonb_build_object('from', starts_on, 'until', ends_on) order by starts_on)
				from given_support where user_id = person.id),
			'paid', (select jsonb_agg(jsonb_build_object('patreonAccount', payment.patreon_id, 'from', payment.starts_on, 'months', payment.months,
					'cents', payment.cents, 'refundedOn', payment.refunded_on, 'refundedCents', payment.refunded_cents) order by payment.starts_on)
				from support_payments payment join patreon_accounts payer on payer.id = payment.patreon_id where payer.user_id = person.id)),
		'reportsSent', (select jsonb_agg(jsonb_build_object('reason', reason, 'note', note, 'at', created_at) order by created_at)
			from reports where reporter_id = person.id),
		'disputesSent', (select jsonb_agg(jsonb_build_object('work', work_name, 'name', dispute_name, 'address', dispute_address,
			'phone', dispute_phone, 'at', disputed_at) order by disputed_at)
			from takedown_places where account_id = person.id and disputed_at is not null),
		'notifications', (select jsonb_agg(jsonb_build_object('type', type, 'details', words, 'at', created_at, 'readAt', read_at) order by created_at)
			from inbox_entries where account_id = person.id)
	) from users person where person.id = $1`

const accountPosts = `
	select jsonb_agg(jsonb_build_object('title', title, 'summary', summary, 'status', status, 'body', body,
		'createdAt', created_at, 'publishedAt', published_at) order by created_at)
	  from posts where author_id = $1 and deleted_at is null`

const accountWorks = `
	select id, jsonb_build_object('name', name, 'type', type, 'blurb', blurb, 'tags', tags, 'adult', is_nsfw,
		'state', lifecycle, 'visibility', visibility, 'version', work_version, 'creditedAuthor', credited_author,
		'nickname', nickname, 'createdAt', created_at, 'updatedAt', updated_at)
	  from drafted_works where owner_id = $1
	   and (deleted_at is null or deleted_at = (select closing_since from users where id = $1)) order by created_at, id`

const profilePictures = `
	select picture.id, picture.blob_id from profile_media picture
	  join public_profiles shown on picture.id in (shown.avatar_media_id, shown.banner_media_id)
	 where shown.user_id = $1 and picture.blob_id is not null`

const workPictures = `
	select media.id, media.blob_id from work_media media join work_version_media kept on kept.media_id = media.id
	 where kept.version_id = working_of($1) and media.blob_id is not null order by media.created_at, media.id`

func (s *Service) WriteAccountCopy(ctx context.Context, owner uuid.UUID, out io.Writer) error {
	archive := zip.NewWriter(out)
	var details, posts json.RawMessage
	if err := s.pool.QueryRow(ctx, accountDetails, owner).Scan(&details); err != nil {
		return fmt.Errorf("read the account to copy: %w", err)
	}
	if err := putJSON(archive, "account.json", details); err != nil {
		return err
	}
	if err := s.pool.QueryRow(ctx, accountPosts, owner).Scan(&posts); err != nil {
		return fmt.Errorf("read the posts to copy: %w", err)
	}
	if posts != nil {
		if err := putJSON(archive, "posts.json", posts); err != nil {
			return err
		}
	}
	missing, err := s.putPictures(ctx, archive, "profile/", profilePictures, owner)
	if err != nil {
		return err
	}
	works, err := s.heldWorks(ctx, owner)
	if err != nil {
		return err
	}
	for _, held := range works {
		left, err := s.putWork(ctx, archive, owner, held)
		if err != nil {
			return fmt.Errorf("copy work %s: %w", held.id, err)
		}
		missing = append(missing, left...)
	}
	if len(missing) > 0 {
		if err := put(archive, "not-included.txt", []byte("These files are missing:\n"+strings.Join(missing, "\n")+"\n")); err != nil {
			return err
		}
	}
	return archive.Close()
}

func (s *Service) heldWorks(ctx context.Context, owner uuid.UUID) ([]heldWork, error) {
	rows, err := s.pool.Query(ctx, accountWorks, owner)
	if err != nil {
		return nil, fmt.Errorf("list the works to copy: %w", err)
	}
	defer rows.Close()
	works := []heldWork{}
	for rows.Next() {
		var held heldWork
		if err := rows.Scan(&held.id, &held.details); err != nil {
			return nil, fmt.Errorf("read a work to copy: %w", err)
		}
		works = append(works, held)
	}
	return works, rows.Err()
}

func (s *Service) putWork(ctx context.Context, archive *zip.Writer, owner uuid.UUID, held heldWork) ([]string, error) {
	tx, err := s.works.BeginReadSnapshot(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	subject, err := s.exportSubject(ctx, tx, held.id, &owner, work.ReadShown, true)
	if err != nil {
		return nil, err
	}
	folder := "works/" + strings.TrimSuffix(format.Filename(subject.name, held.id.String()[:8], "", "."), ".") + "/"
	missing := []string{}
	if err := private.RestorePrompts(ctx, tx, subject.version.ID, subject.parts); err != nil {
		missing = append(missing, folder+"the text of some private prompts")
	}
	parts, err := part.ServeParts(subject.workType, subject.parts)
	if err != nil {
		return nil, err
	}
	page := copiedPage{Work: held.details, Look: subject.version.Metadata.Look, Parts: parts}
	if err := putJSON(archive, folder+"work.json", page); err != nil {
		return nil, err
	}
	left, err := s.putPictures(ctx, archive, folder+"pictures/", workPictures, held.id)
	if err != nil {
		return nil, err
	}
	missing = append(missing, left...)
	subject.gallery = wholeGallery(subject.parts)
	err = s.writeOffered(ctx, tx, subject, func(offered format.Offered, written format.MainFile, failed error) error {
		name := folder + format.Filename(subject.name, "", offered.Label, written.Extension)
		if failed != nil {
			missing = append(missing, name)
			return nil
		}
		method := zip.Deflate
		if written.Stream != nil {
			method = zip.Store
		}
		file, err := create(archive, name, method)
		if err != nil {
			return err
		}
		return written.Send(file)
	})
	if err != nil {
		return nil, err
	}
	older, err := private.NewService(s.pool).OpenPreservedPrompts(ctx, owner, held.id)
	if errors.Is(err, private.ErrNotFound) {
		return missing, nil
	}
	if err != nil {
		return nil, err
	}
	return missing, put(archive, folder+"older-private-prompts.json", older.Body)
}

func wholeGallery(parts []part.Part) *GallerySelection {
	whole := &GallerySelection{}
	for _, element := range parts {
		if set, isSet := element.Content.(part.ImageSet); isSet {
			for _, image := range set.Images {
				whole.Images = append(whole.Images, image.MediaID)
			}
		}
	}
	return whole
}

func (s *Service) putPictures(ctx context.Context, archive *zip.Writer, folder, query string, of uuid.UUID) ([]string, error) {
	rows, err := s.pool.Query(ctx, query, of)
	if err != nil {
		return nil, fmt.Errorf("list the pictures to copy: %w", err)
	}
	defer rows.Close()
	type picture struct{ id, blob uuid.UUID }
	pictures := []picture{}
	for rows.Next() {
		var one picture
		if err := rows.Scan(&one.id, &one.blob); err != nil {
			return nil, fmt.Errorf("read a picture to copy: %w", err)
		}
		pictures = append(pictures, one)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list the pictures to copy: %w", err)
	}
	missing := []string{}
	for _, one := range pictures {
		name := folder + one.id.String()
		mediaType, data, err := s.readPicture(ctx, one.blob)
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if err != nil {
			missing = append(missing, name)
			continue
		}
		if _, kind, found := strings.Cut(mediaType, "image/"); found {
			name += "." + kind
		}
		if err := put(archive, name, data); err != nil {
			return nil, err
		}
	}
	return missing, nil
}

func (s *Service) readPicture(ctx context.Context, blobID uuid.UUID) (mediaType string, data []byte, err error) {
	media, err := s.blobMedia(ctx, blobID, 0)
	if err != nil {
		return "", nil, err
	}
	data, err = media.Read()
	return media.MediaType, data, err
}

func putJSON(archive *zip.Writer, name string, value any) error {
	written, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("write %s: %w", name, err)
	}
	var readable bytes.Buffer
	if err := json.Indent(&readable, written, "", "  "); err != nil {
		return fmt.Errorf("write %s: %w", name, err)
	}
	return put(archive, name, readable.Bytes())
}

func create(archive *zip.Writer, name string, method uint16) (io.Writer, error) {
	return archive.CreateHeader(&zip.FileHeader{Name: name, Method: method, Modified: time.Now()})
}

func put(archive *zip.Writer, name string, body []byte) error {
	file, err := create(archive, name, zip.Deflate)
	if err != nil {
		return err
	}
	_, err = file.Write(body)
	return err
}

// copyOwner lets in a suspended, closing or closed account, unless staff said it gets no copy
func copyOwner(c *gin.Context) (api.Account, bool) {
	current, err := api.Current(c)
	if err == nil && current != nil {
		closed := current.Lock != nil && current.Lock.Closed
		if closed && current.Lock.MayCopy || !closed && current.ClosesAt != nil {
			return *current, true
		}
	}
	return api.SignedInOrSuspended(c, "downloading your data")
}

func (h *Handlers) DownloadAccountCopy(c *gin.Context) {
	current, ok := copyOwner(c)
	if !ok {
		return
	}
	c.Header("Content-Type", "application/zip")
	c.Header("Content-Disposition", `attachment; filename="illarin-`+format.Filename(current.Handle, "", "", ".zip")+`"`)
	c.Header("Cache-Control", "private, no-store")
	c.Header("X-Content-Type-Options", "nosniff")
	c.Status(http.StatusOK)
	if err := h.downloads.WriteAccountCopy(c.Request.Context(), current.ID, c.Writer); err != nil {
		api.Noted(c, err, "A copy of someone's data stopped halfway.")
		panic(http.ErrAbortHandler)
	}
}
