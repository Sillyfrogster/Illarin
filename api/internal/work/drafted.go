// Drafted changes are what a published work holds that its readers have not seen yet.
package work

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"hash"
	"strconv"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/part"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type versionDigest struct {
	content string
	whole   string
}

func (s *Service) workDigest(ctx context.Context, tx pgx.Tx, version FullVersion) (versionDigest, error) {
	content, err := s.contentFingerprint(ctx, tx, version)
	if err != nil {
		return versionDigest{}, err
	}
	whole := sha256.New()
	fmt.Fprintf(whole, "content\x00%s\n", content)
	if err := digestDetails(ctx, tx, version, whole); err != nil {
		return versionDigest{}, err
	}
	for _, element := range version.Parts {
		if element.Content == nil || element.Content.Empty() {
			continue
		}
		options, err := json.Marshal(element.Options)
		if err != nil {
			return versionDigest{}, err
		}
		if prompts, ok := element.Content.(part.PromptList); ok {
			for _, fragment := range prompts.Fragments {
				if fragment.Private {
					fmt.Fprintf(whole, "private\x00%s\n", fragment.ID)
				}
			}
		}
		if element.Role == part.RoleCreatorNotes {
			notes, err := element.ContentJSON()
			if err != nil {
				return versionDigest{}, err
			}
			fmt.Fprintf(whole, "notes\x00%s\n", notes)
		}
		fmt.Fprintf(whole, "part\x00%s\x00%t\x00%s\n", element.Role, element.Hidden, options)
	}
	return versionDigest{content: content, whole: hex.EncodeToString(whole.Sum(nil))}, nil
}

func digestDetails(ctx context.Context, tx pgx.Tx, version FullVersion, into hash.Hash) error {
	about := version.Metadata
	var cover, display *uuid.UUID
	var look string
	var adultByStaff bool
	err := tx.QueryRow(ctx, `
		select version.look::text, work.adult_by_staff,
		       (select blob_id from work_media where id = version.cover_media_id),
		       (select media.blob_id from display_covers shown join work_media media on media.id = shown.media_id
		         where shown.version_id = version.id)
		  from work_versions version join works work on work.id = version.work_id
		 where version.id = $1
	`, version.ID).Scan(&look, &adultByStaff, &cover, &display)
	if err != nil {
		return fmt.Errorf("read the details to compare: %w", err)
	}
	nsfw := "unanswered"
	if adultByStaff || about.IsNSFW != nil {
		nsfw = strconv.FormatBool(adultByStaff || *about.IsNSFW)
	}
	if cover == nil {
		cover = &uuid.Nil
	}
	fmt.Fprintf(into, "catalog\x00%s\x00%s\x00%s\x00%s\x00%s\x00%s\n",
		about.Name, about.Blurb, strings.Join(about.Tags, "\x00"), nsfw, cover, look)
	if display != nil {
		fmt.Fprintf(into, "display cover\x00%s\n", display)
	}
	return nil
}

// UnpublishedChanges says whether a published work has drafted changes it has not published
func (s *Service) UnpublishedChanges(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (bool, error) {
	drafted, err := s.DraftedChanges(ctx, tx, workID)
	return drafted.Any, err
}

// Drafted says whether anything waits for Publish, and whether that includes the work itself
type Drafted struct {
	Any     bool
	Content bool
}

func (s *Service) DraftedChanges(ctx context.Context, tx pgx.Tx, workID uuid.UUID) (Drafted, error) {
	var edited bool
	if err := tx.QueryRow(ctx, `select working_of($1) is distinct from shown_of($1)`, workID).Scan(&edited); err != nil {
		return Drafted{}, fmt.Errorf("find the draft to compare: %w", err)
	}
	if !edited {
		return Drafted{}, nil
	}
	digests := make([]versionDigest, 2)
	for i, read := range []func(context.Context, pgx.Tx, uuid.UUID) (FullVersion, error){ReadShown, ReadWorking} {
		version, err := read(ctx, tx, workID)
		if err != nil {
			return Drafted{}, err
		}
		if err := private.RestorePrompts(ctx, tx, version.ID, version.Parts); err != nil {
			return Drafted{}, err
		}
		if digests[i], err = s.workDigest(ctx, tx, version); err != nil {
			return Drafted{}, err
		}
	}
	published, reviewed := digests[0], digests[1]
	return Drafted{
		Any:     reviewed.whole != published.whole,
		Content: reviewed.content != published.content,
	}, nil
}
