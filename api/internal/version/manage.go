package version

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/Sillyfrogster/Illarin/api/internal/block"
	"github.com/Sillyfrogster/Illarin/api/internal/format"
	"github.com/Sillyfrogster/Illarin/api/internal/private"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const MaxWithdrawalExplanationRunes = 1000

var (
	ErrWithdrawalExplanationRequired = errors.New("a withdrawal needs a public explanation")
	ErrWithdrawalExplanationTooLong  = errors.New("the withdrawal explanation is too long")
	ErrCurrentVersionWithdrawal      = errors.New("publish a replacement before withdrawing the current version")
	ErrVersionAlreadyWithdrawn       = errors.New("the version is already withdrawn")
)

// RestoreVersion puts an earlier version's work into the draft and leaves the page as it is
func (s *Service) RestoreVersion(ctx context.Context, ownerID, workID uuid.UUID, number int, candidate *work.Candidate) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	workType, err := candidate.LockDraft(ctx, tx, ownerID, workID)
	if err != nil {
		return err
	}
	recorded, err := work.ReadVersion(ctx, tx, workID, number)
	if err != nil {
		return err
	}
	if recorded.Type != workType {
		return work.ErrNotFound
	}
	if err := private.PrepareRestoration(ctx, tx, workID, recorded.ID, recorded.Blocks); err != nil {
		return err
	}
	var notes string
	if err := tx.QueryRow(ctx, `select creator_notes from drafted_works where id = $1`, workID).Scan(&notes); err != nil {
		return fmt.Errorf("read the notes to keep: %w", err)
	}
	if err := block.SaveDraft(ctx, tx, workID, recorded.Blocks); err != nil {
		return fmt.Errorf("restore the recorded parts: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		update work_versions draft
		   set (name, is_nsfw, credited_author, nickname, work_version, original_format, original_file_id, cover_media_id)
		     = (recorded.name, recorded.is_nsfw, recorded.credited_author, recorded.nickname, recorded.work_version,
		        recorded.original_format, recorded.original_file_id, recorded.cover_media_id),
		       creator_notes = $3
		  from work_versions recorded
		 where draft.id = draft_of($1) and recorded.id = $2
	`, workID, recorded.ID, notes); err != nil {
		return fmt.Errorf("restore the recorded details: %w", err)
	}
	if err := restorePictures(ctx, tx, workID, recorded.ID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from work_kept_data where version_id = draft_of($1)`, workID); err != nil {
		return fmt.Errorf("clear the data to restore: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		insert into work_kept_data (version_id, owner_type, owner_id, namespace, payload)
		select draft_of($1), owner_type, owner_id, namespace, payload from work_kept_data where version_id = $2
	`, workID, recorded.ID); err != nil {
		return fmt.Errorf("restore the recorded data: %w", err)
	}
	if _, err := tx.Exec(ctx, `update works set updated_at = now() where id = $1`, workID); err != nil {
		return fmt.Errorf("mark the work as changed: %w", err)
	}
	if err := s.writeSummary(ctx, tx, workID); err != nil {
		return err
	}
	if err := s.matchApps(ctx, tx, workID); err != nil {
		return err
	}
	return candidate.Commit(ctx, tx, workID)
}

// restorePictures keeps the pictures the page itself uses beside the recorded ones
func restorePictures(ctx context.Context, tx pgx.Tx, workID, recordedID uuid.UUID) error {
	if _, err := tx.Exec(ctx, `
		delete from work_version_media kept using work_versions draft
		 where draft.id = draft_of($1) and kept.version_id = draft.id
		   and position(kept.media_id::text in draft.look::text || draft.creator_notes) = 0
	`, workID); err != nil {
		return fmt.Errorf("clear the pictures to restore: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		insert into work_version_media (version_id, work_id, media_id)
		select draft_of($1), $1, media_id from work_version_media where version_id = $2 on conflict do nothing
	`, workID, recordedID); err != nil {
		return fmt.Errorf("restore the recorded pictures: %w", err)
	}
	return nil
}

// DiscardChanges deletes the draft of a published work, which leaves what visitors see
func (s *Service) DiscardChanges(ctx context.Context, ownerID, workID uuid.UUID, candidate *work.Candidate) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := candidate.Lock(ctx, tx, ownerID, workID); err != nil {
		return err
	}
	var published bool
	if err := tx.QueryRow(ctx, `select published_version_id is not null from works where id = $1`, workID).Scan(&published); err != nil {
		return fmt.Errorf("read the work to discard changes of: %w", err)
	}
	if !published {
		return work.ErrWorkIsDraft
	}
	if _, err := tx.Exec(ctx, `delete from work_versions where id = draft_of($1)`, workID); err != nil {
		return fmt.Errorf("discard the draft: %w", err)
	}
	if err := s.matchApps(ctx, tx, workID); err != nil {
		return err
	}
	return candidate.Commit(ctx, tx, workID)
}

func (s *Service) matchApps(ctx context.Context, tx pgx.Tx, workID uuid.UUID) error {
	var stored []byte
	if err := tx.QueryRow(ctx, `select formats from drafted_works where id = $1`, workID).Scan(&stored); err != nil {
		return fmt.Errorf("read the formats of a work: %w", err)
	}
	offered, err := summary.Offered(stored)
	if err != nil {
		return err
	}
	return private.MatchApps(ctx, tx, workID, private.EligibleApps(s.reg, format.OfferedIDs(offered)))
}

func (s *Service) CorrectVersionNotes(ctx context.Context, ownerID, workID uuid.UUID, number int, summary, notes string) error {
	summary = strings.TrimSpace(summary)
	notes = strings.TrimSpace(notes)
	if utf8.RuneCountInString(summary) > MaxSummaryRunes || utf8.RuneCountInString(notes) > MaxNotesRunes {
		return ErrSummaryTooLong
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := work.LockEditable(ctx, tx, ownerID, workID); err != nil {
		return err
	}
	result, err := tx.Exec(ctx, `
		update work_versions set summary = $3, notes = $4, notes_edited_at = now()
		 where work_id = $1 and number = $2
	`, workID, number, summary, notes)
	if err != nil {
		return fmt.Errorf("correct the version notes: %w", err)
	}
	if result.RowsAffected() != 1 {
		return work.ErrNotFound
	}
	return tx.Commit(ctx)
}

func (s *Service) WithdrawVersion(ctx context.Context, ownerID, workID uuid.UUID, number int, explanation string) error {
	explanation = strings.TrimSpace(explanation)
	if explanation == "" {
		return ErrWithdrawalExplanationRequired
	}
	if utf8.RuneCountInString(explanation) > MaxWithdrawalExplanationRunes {
		return ErrWithdrawalExplanationTooLong
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := work.LockEditable(ctx, tx, ownerID, workID); err != nil {
		return err
	}
	var current, chosen uuid.UUID
	var withdrawn bool
	err = tx.QueryRow(ctx, `
		select work.published_version_id, version.id, version.withdrawn_at is not null
		  from works work join work_versions version on version.work_id = work.id
		 where work.id = $1 and version.number = $2 for update of work, version
	`, workID, number).Scan(&current, &chosen, &withdrawn)
	if errors.Is(err, pgx.ErrNoRows) {
		return work.ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("read the version to withdraw: %w", err)
	}
	if chosen == current {
		return ErrCurrentVersionWithdrawal
	}
	if withdrawn {
		return ErrVersionAlreadyWithdrawn
	}
	if _, err := tx.Exec(ctx, `
		update work_versions set withdrawn_at = now(), withdrawal_explanation = $2 where id = $1
	`, chosen, explanation); err != nil {
		return fmt.Errorf("withdraw the version: %w", err)
	}
	return tx.Commit(ctx)
}
