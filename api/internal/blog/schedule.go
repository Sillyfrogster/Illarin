package blog

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	SchedulePending    = "pending"
	SchedulePublishing = "publishing"
	SchedulePublished  = "published"
	ScheduleCancelled  = "cancelled"
	ScheduleStopped    = "stopped"
)

const SchedulePoll = 15 * time.Second

const ScheduleLease = 2 * time.Minute

const ScheduleAttempts = 5

var (
	ErrScheduleNotFound   = errors.New("no such schedule for that post")
	ErrAlreadyScheduled   = errors.New("the post already has an edition waiting to publish")
	ErrSchedulePublishing = errors.New("the schedule is already publishing")
)

const (
	stoppedBySwitch       = "Its writer can no longer write for the blog."
	stoppedByAddress      = "Another post took its address first."
	stoppedByFailure      = "Illarin couldn't publish it."
	stoppedByUnpublishing = "The post was unpublished first."
	stoppedByDeletion     = "The post was deleted first."
)

type Schedule struct {
	ID             uuid.UUID
	RevisionID     uuid.UUID
	RevisionNumber int
	At             time.Time
	State          string
	StoppedBecause string
	CreatedBy      string
	CreatedAt      time.Time
	TellEveryone   bool
	// true when the writing changed after this revision was kept
	Behind bool
}

func (s *Service) SchedulePost(
	ctx context.Context,
	editor Editor,
	id uuid.UUID,
	version int,
	at time.Time,
	tellEveryone bool,
) (Post, error) {
	current, err := s.post(ctx, id)
	if err != nil {
		return Post{}, err
	}
	if err := s.mayManage(ctx, editor, current); err != nil {
		return Post{}, err
	}
	if err := s.checkInstant(at); err != nil {
		return Post{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Post{}, fmt.Errorf("begin scheduling: %w", err)
	}
	defer tx.Rollback(ctx)
	locked, err := lockPost(ctx, tx, id)
	if err != nil {
		return Post{}, err
	}
	if locked.Version != version {
		return Post{}, Stale{Version: locked.Version, UpdatedAt: locked.UpdatedAt}
	}
	if locked.Status == StatusUnpublished {
		return Post{}, ErrPostUnpublished
	}
	if err := readyToPublish(locked); err != nil {
		return Post{}, err
	}
	revisionID, err := captureRevision(ctx, tx, editor, locked, RevisionSchedule)
	if err != nil {
		return Post{}, err
	}
	if err := carryUsesForward(ctx, tx, id, revisionID); err != nil {
		return Post{}, err
	}
	scheduleID := uuid.New()
	_, err = tx.Exec(ctx, `
		insert into post_schedules (id, post_id, revision_id, due_at, created_by, tell_everyone)
		values ($1, $2, $3, $4, $5, $6)
	`, scheduleID, id, revisionID, at.UTC(), editor.ID, tellEveryone)
	if isUniqueViolation(err) {
		return Post{}, ErrAlreadyScheduled
	}
	if err != nil {
		return Post{}, fmt.Errorf("keep the schedule: %w", err)
	}
	err = recordActivity(ctx, tx, change{
		Actor: editor.ID, Action: "post.scheduled",
		PostID: &id, RevisionID: &revisionID, ScheduleID: &scheduleID,
		Before: locked.Status, After: locked.Status,
	})
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, fmt.Errorf("commit scheduling: %w", err)
	}
	return s.post(ctx, id)
}

func (s *Service) ReplaceSchedule(
	ctx context.Context,
	editor Editor,
	id, revisionID uuid.UUID,
	at time.Time,
	tellEveryone bool,
) (Post, error) {
	current, err := s.post(ctx, id)
	if err != nil {
		return Post{}, err
	}
	if err := s.mayManage(ctx, editor, current); err != nil {
		return Post{}, err
	}
	if err := s.checkInstant(at); err != nil {
		return Post{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Post{}, fmt.Errorf("begin schedule replacement: %w", err)
	}
	defer tx.Rollback(ctx)
	locked, err := lockPost(ctx, tx, id)
	if err != nil {
		return Post{}, err
	}
	waiting, err := lockWaitingSchedule(ctx, tx, id)
	if err != nil {
		return Post{}, err
	}
	if _, err := lockedRevision(ctx, tx, id, revisionID); err != nil {
		return Post{}, err
	}
	_, err = tx.Exec(ctx, `
		update post_schedules
		   set revision_id = $2, due_at = $3, tell_everyone = $4, attempts = 0,
		       lease_token = null, lease_expires_at = null, updated_at = now()
		 where id = $1
	`, waiting, revisionID, at.UTC(), tellEveryone)
	if err != nil {
		return Post{}, fmt.Errorf("replace the scheduled edition: %w", err)
	}
	err = recordActivity(ctx, tx, change{
		Actor: editor.ID, Action: "post.schedule.replaced",
		PostID: &id, RevisionID: &revisionID, ScheduleID: &waiting,
		Before: locked.Status, After: locked.Status,
	})
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, fmt.Errorf("commit schedule replacement: %w", err)
	}
	return s.post(ctx, id)
}

func (s *Service) CancelSchedule(ctx context.Context, editor Editor, id uuid.UUID) (Post, error) {
	current, err := s.post(ctx, id)
	if err != nil {
		return Post{}, err
	}
	if err := s.mayManage(ctx, editor, current); err != nil {
		return Post{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Post{}, fmt.Errorf("begin schedule cancellation: %w", err)
	}
	defer tx.Rollback(ctx)
	locked, err := lockPost(ctx, tx, id)
	if err != nil {
		return Post{}, err
	}
	waiting, err := lockWaitingSchedule(ctx, tx, id)
	if errors.Is(err, ErrScheduleNotFound) {
		return current, nil
	}
	if err != nil {
		return Post{}, err
	}
	if err := settleSchedule(ctx, tx, waiting, ScheduleCancelled, ""); err != nil {
		return Post{}, err
	}
	err = recordActivity(ctx, tx, change{
		Actor: editor.ID, Action: "post.schedule.cancelled",
		PostID: &id, ScheduleID: &waiting,
		Before: locked.Status, After: locked.Status,
	})
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, fmt.Errorf("commit schedule cancellation: %w", err)
	}
	return s.post(ctx, id)
}

func (s *Service) RunScheduler(ctx context.Context, onError func(error)) {
	ticker := time.NewTicker(SchedulePoll)
	defer ticker.Stop()
	for {
		_, err := s.PublishDueSchedules(ctx, s.now())
		if err != nil && ctx.Err() == nil && onError != nil {
			onError(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) PublishDueSchedules(ctx context.Context, now time.Time) (int, error) {
	settled := 0
	for {
		leased, held, err := s.leaseDueSchedule(ctx, now)
		if err != nil || !held {
			return settled, err
		}
		if err := s.publishLeased(ctx, leased); err != nil {
			return settled, err
		}
		settled++
	}
}

type leased struct {
	ID         uuid.UUID
	PostID     uuid.UUID
	RevisionID uuid.UUID
	CreatedBy  *uuid.UUID
	Tell       bool
	Token      uuid.UUID
	Tries      int
}

func (s *Service) leaseDueSchedule(ctx context.Context, now time.Time) (leased, bool, error) {
	var held leased
	held.Token = uuid.New()
	err := s.pool.QueryRow(ctx, `
		with candidate as (
			select id
			  from post_schedules
			 where due_at <= $1
			   and (state = $4
			        or (state = $5 and lease_expires_at <= $1))
			 order by due_at
			 for update skip locked
			 limit 1
		)
		update post_schedules schedule
		   set state = $5, attempts = attempts + 1,
		       lease_token = $2, lease_expires_at = $3, updated_at = $1
		  from candidate
		 where schedule.id = candidate.id
		returning schedule.id, schedule.post_id, schedule.revision_id,
		          schedule.created_by, schedule.tell_everyone, schedule.attempts
	`, now, held.Token, now.Add(ScheduleLease), SchedulePending, SchedulePublishing).Scan(
		&held.ID, &held.PostID, &held.RevisionID, &held.CreatedBy, &held.Tell, &held.Tries,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return leased{}, false, nil
	}
	if err != nil {
		return leased{}, false, fmt.Errorf("lease a due schedule: %w", err)
	}
	return held, true, nil
}

func (s *Service) publishLeased(ctx context.Context, held leased) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin scheduled publishing: %w", err)
	}
	defer tx.Rollback(ctx)
	locked, err := lockRemovedPost(ctx, tx, held.PostID)
	if err != nil {
		return err
	}
	still, err := heldByThisAttempt(ctx, tx, held)
	if err != nil || !still {
		return err
	}
	kept, err := lockedRevision(ctx, tx, held.PostID, held.RevisionID)
	if err != nil {
		return err
	}
	refusal, err := refusesLeased(ctx, tx, held, locked, kept)
	if err != nil {
		return err
	}
	if refusal != "" {
		if err := settleSchedule(ctx, tx, held.ID, ScheduleStopped, refusal); err != nil {
			return err
		}
		err = recordScheduleRun(ctx, tx, held, locked, "post.schedule.stopped", locked.Status)
		if err != nil {
			return err
		}
		return commitScheduleRun(ctx, tx)
	}
	err = makePublic(ctx, tx, locked, held.RevisionID, actorOf(held, locked), kept.Slug, held.Tell)
	if err != nil {
		return err
	}
	if err := settleSchedule(ctx, tx, held.ID, SchedulePublished, ""); err != nil {
		return err
	}
	err = recordScheduleRun(ctx, tx, held, locked, "post.published", StatusPublished)
	if err != nil {
		return err
	}
	return commitScheduleRun(ctx, tx)
}

func refusesLeased(
	ctx context.Context,
	tx pgx.Tx,
	held leased,
	locked working,
	kept working,
) (string, error) {
	if held.Tries > ScheduleAttempts {
		return stoppedByFailure, nil
	}
	var mayPublish bool
	err := tx.QueryRow(ctx, `
		select exists (select 1 from blog_writers where user_id = $1)
		    or exists (select 1 from users where id = $1 and role = 'admin')
	`, locked.AuthorID).Scan(&mayPublish)
	if err != nil {
		return "", fmt.Errorf("read whether the author may still publish: %w", err)
	}
	if !mayPublish {
		return stoppedBySwitch, nil
	}
	if locked.DeletedAt != nil {
		return stoppedByDeletion, nil
	}
	if locked.Status == StatusUnpublished {
		return stoppedByUnpublishing, nil
	}
	if locked.PublishedAt != nil {
		return "", nil
	}
	taken, err := addressTaken(ctx, tx, held.PostID, kept.Slug)
	if err != nil {
		return "", err
	}
	if taken {
		return stoppedByAddress, nil
	}
	return "", nil
}

func heldByThisAttempt(ctx context.Context, tx pgx.Tx, held leased) (bool, error) {
	var found bool
	err := tx.QueryRow(ctx, `
		select true from post_schedules
		 where id = $1 and lease_token = $2 and state = $3
		   for update
	`, held.ID, held.Token, SchedulePublishing).Scan(&found)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("check the schedule lease: %w", err)
	}
	return found, nil
}

func lockWaitingSchedule(ctx context.Context, tx pgx.Tx, postID uuid.UUID) (uuid.UUID, error) {
	var id uuid.UUID
	var state string
	err := tx.QueryRow(ctx, `
		select id, state from post_schedules
		 where post_id = $1 and state in ($2, $3)
		   for update
	`, postID, SchedulePending, SchedulePublishing).Scan(&id, &state)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrScheduleNotFound
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("hold the waiting schedule: %w", err)
	}
	if state == SchedulePublishing {
		return uuid.Nil, ErrSchedulePublishing
	}
	return id, nil
}

func settleSchedule(ctx context.Context, tx pgx.Tx, id uuid.UUID, state, because string) error {
	_, err := tx.Exec(ctx, `
		update post_schedules
		   set state = $2, stopped_because = $3, settled_at = now(),
		       lease_token = null, lease_expires_at = null, updated_at = now()
		 where id = $1
	`, id, state, nullable(because))
	if err != nil {
		return fmt.Errorf("settle the schedule: %w", err)
	}
	return nil
}

func recordScheduleRun(
	ctx context.Context,
	tx pgx.Tx,
	held leased,
	locked working,
	action string,
	after string,
) error {
	return recordActivity(ctx, tx, change{
		Actor: actorOf(held, locked), Credential: CredentialSystem, Action: action,
		PostID: &held.PostID, RevisionID: &held.RevisionID,
		ScheduleID: &held.ID, Before: locked.Status, After: after,
	})
}

func commitScheduleRun(ctx context.Context, tx pgx.Tx) error {
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit scheduled publishing: %w", err)
	}
	return nil
}

func actorOf(held leased, locked working) uuid.UUID {
	if held.CreatedBy != nil {
		return *held.CreatedBy
	}
	return locked.AuthorID
}

func (s *Service) checkInstant(at time.Time) error {
	if at.IsZero() {
		return FieldError{Field: "at", Message: "Say when the post goes live."}
	}
	if !at.After(s.now()) {
		return FieldError{Field: "at", Message: "Choose a time that has not passed yet."}
	}
	return nil
}

func stopSchedulesBy(ctx context.Context, tx pgx.Tx, authorID uuid.UUID) error {
	_, err := tx.Exec(ctx, `
		update post_schedules schedule
		   set state = $2, stopped_because = $3, settled_at = now(),
		       lease_token = null, lease_expires_at = null, updated_at = now()
		  from posts post
		 where post.id = schedule.post_id and post.author_id = $1
		   and schedule.state in ($4, $5)
	`, authorID, ScheduleStopped, stoppedBySwitch, SchedulePending, SchedulePublishing)
	if err != nil {
		return fmt.Errorf("stop the schedules a former writer left: %w", err)
	}
	return nil
}

func (s *Service) attachSchedules(ctx context.Context, posts []Post) error {
	if len(posts) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(posts))
	for index := range posts {
		ids = append(ids, posts[index].ID)
	}
	rows, err := s.pool.Query(ctx, `
		select distinct on (schedule.post_id)
		       schedule.post_id, schedule.id, schedule.revision_id, revision.number,
		       schedule.due_at, schedule.state, schedule.stopped_because,
		       maker.username, schedule.created_at, schedule.tell_everyone,
		       `+differs+`
		  from post_schedules schedule
		  join post_revisions revision on revision.id = schedule.revision_id
		  join posts post on post.id = schedule.post_id
		  left join users maker on maker.id = schedule.created_by
		 where schedule.post_id = any($1)
		 order by schedule.post_id, schedule.created_at desc
	`, ids)
	if err != nil {
		return fmt.Errorf("read what posts are waiting to publish: %w", err)
	}
	defer rows.Close()
	latest := make(map[uuid.UUID]Schedule, len(posts))
	for rows.Next() {
		var postID uuid.UUID
		var one Schedule
		var because, maker *string
		err := rows.Scan(
			&postID, &one.ID, &one.RevisionID, &one.RevisionNumber,
			&one.At, &one.State, &because, &maker, &one.CreatedAt,
			&one.TellEveryone, &one.Behind,
		)
		if err != nil {
			return fmt.Errorf("read what a post is waiting to publish: %w", err)
		}
		if because != nil {
			one.StoppedBecause = *because
		}
		if maker != nil {
			one.CreatedBy = *maker
		}
		latest[postID] = one
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read what posts are waiting to publish: %w", err)
	}
	for index := range posts {
		if found, held := latest[posts[index].ID]; held {
			schedule := found
			posts[index].Schedule = &schedule
		}
	}
	return nil
}

func overtakeSchedule(
	ctx context.Context,
	tx pgx.Tx,
	editor Editor,
	locked working,
	after string,
) error {
	waiting, err := lockWaitingSchedule(ctx, tx, locked.ID)
	if errors.Is(err, ErrScheduleNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := settleSchedule(ctx, tx, waiting, ScheduleCancelled, ""); err != nil {
		return err
	}
	return recordActivity(ctx, tx, change{
		Actor:  editor.ID,
		Action: "post.schedule.cancelled",
		PostID: &locked.ID, ScheduleID: &waiting,
		Before: locked.Status, After: after,
	})
}
