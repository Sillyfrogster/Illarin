package staff

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

var ErrWrongName = errors.New("the typed name is not the work's name")

const filesOf = `
	select blob_id from work_media where work_id = $1 and blob_id is not null
	union select blob_id from work_original_files where work_id = $1 and blob_id is not null
	union select blob_id from work_files where work_id = $1 and blob_id is not null
	union select blob_id from upload_operations where (work_id = $1 or target_work_id = $1) and blob_id is not null`

// Erase deletes a taken-down work for good, and bars its files here and everywhere else they are used
func (s *Service) Erase(ctx context.Context, admin api.Account, id uuid.UUID, typedName, rawReason string) error {
	reason, err := cleanReason(rawReason)
	if err != nil {
		return err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin erasing a work: %w", err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `select from works where id = $1 for update`, id); err != nil {
		return fmt.Errorf("lock a work to erase: %w", err)
	}
	var owner *uuid.UUID
	var name string
	err = tx.QueryRow(ctx, `
		select owner_id, name from shown_works where id = $1 and taken_down_at is not null
	`, id).Scan(&owner, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrWorkNotFound
	}
	if err != nil {
		return fmt.Errorf("find a work to erase: %w", err)
	}
	if strings.TrimSpace(typedName) != strings.TrimSpace(name) {
		return ErrWrongName
	}
	rows, err := tx.Query(ctx, filesOf, id)
	if err != nil {
		return fmt.Errorf("list the files to erase: %w", err)
	}
	files, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return fmt.Errorf("list the files to erase: %w", err)
	}
	if err := finish(ctx, tx, admin.ID, caseSubject{account: owner, work: &id}, OutcomeTakenDown); err != nil {
		return err
	}
	if err := storage.Block(ctx, tx, files, string(ActionEraseWork), admin.ID); err != nil {
		return err
	}
	if err := storage.RemoveWorks(ctx, tx, []uuid.UUID{id}); err != nil {
		return err
	}
	if err := removal.Record(ctx, tx, removal.Removal{ID: id, Kind: removal.Work, State: removal.Erased}); err != nil {
		return err
	}
	if err := record(ctx, tx, deed{
		actor: admin.ID, action: ActionEraseWork, caseSubject: caseSubject{account: owner}, workName: name, reason: reason,
	}); err != nil {
		return err
	}
	if owner != nil {
		if err := notify.Record(ctx, tx, notify.Event{
			Type: notify.WorkErased, Account: owner, Words: notify.Words{WorkName: name, Reason: reason},
		}); err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit erasing a work: %w", err)
	}
	return nil
}

// SharedFiles lists every other place that would lose a file if the work were erased
func (s *Service) SharedFiles(ctx context.Context, id uuid.UUID) ([]SharedFile, error) {
	rows, err := s.pool.Query(ctx, `
		with file as (`+filesOf+`), other as (
			select work_id from work_media where blob_id in (select blob_id from file)
			union select work_id from work_original_files where blob_id in (select blob_id from file)
			union select work_id from work_files where blob_id in (select blob_id from file)
		)
		select 'work', work.id::text, work.name, coalesce(creator.username, '')
		  from shown_works work left join users creator on creator.id = work.owner_id
		 where work.id in (select work_id from other) and work.id <> $1
		union all
		select distinct 'profile', person.username, person.username, person.username
		  from profile_media picture join users person on person.id = picture.user_id
		 where picture.blob_id in (select blob_id from file)
		union all
		select distinct 'post', post.id::text, post.title, ''
		  from post_media picture join posts post on post.id = picture.post_id
		 where picture.blob_id in (select blob_id from file)
		 order by 1, 3
	`, id)
	if err != nil {
		return nil, fmt.Errorf("find where else a file is used: %w", err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[SharedFile])
	if err != nil {
		return nil, fmt.Errorf("find where else a file is used: %w", err)
	}
	return found, nil
}

// bytes that could not be deleted are tried again every hour, so the work still counts as erased
func (h *Handlers) EraseWork(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	admin, ok := api.Admin(c, "erase a work")
	if !ok {
		return
	}
	var request EraseRequest
	if err := api.DecodeOneJSON(c.Request.Body, &request); err != nil {
		api.Refuse(c, http.StatusBadRequest, "Send the name and the reason as JSON.")
		return
	}
	err := h.staff.Erase(c.Request.Context(), admin, id, request.Name, request.Reason)
	if errors.Is(err, ErrWrongName) {
		api.RefuseField(c, http.StatusBadRequest, "name", "Type the name exactly as it's written.")
		return
	}
	if err == nil {
		if failed := h.files.DeleteBlocked(c.Request.Context()); failed != nil {
			api.Noted(c, failed, "Files of an erased work are still on the disk.")
		}
	}
	answerDecision(c, err)
}

func (h *Handlers) GetSharedFiles(c *gin.Context) {
	id, ok := api.PathID(c, "id")
	if !ok {
		return
	}
	if _, ok := api.Staff(c, "see where a file is used"); !ok {
		return
	}
	found, err := h.staff.SharedFiles(c.Request.Context(), id)
	if err != nil {
		api.Fail(c, err, "That didn't show where else its files are used. Try again.")
		return
	}
	c.JSON(http.StatusOK, found)
}
