package notify

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type FollowState string

const (
	NotFollowing     FollowState = "none"
	Following        FollowState = "following"
	StoppedFollowing FollowState = "stopped"
)

var (
	ErrNothingToFollow = errors.New("no published work has that id")
	ErrOwnWork         = errors.New("a work's owner cannot follow it")
)

// StartFollowing follows a published work the account does not own.
func (s *Service) StartFollowing(ctx context.Context, account, work uuid.UUID) (FollowState, error) {
	return s.setFollow(ctx, account, work, Following)
}

// a stopped follow is remembered, so the account is not offered it again
func (s *Service) StopFollowing(ctx context.Context, account, work uuid.UUID) (FollowState, error) {
	return s.setFollow(ctx, account, work, StoppedFollowing)
}

func (s *Service) setFollow(ctx context.Context, account, work uuid.UUID, state FollowState) (FollowState, error) {
	var isOwner bool
	err := s.pool.QueryRow(ctx, `
		with target as (
			select id, owner_id is not distinct from $1 as is_owner
			  from works
			 where id = $2 and lifecycle = 'published' and deleted_at is null and taken_down_at is null
		), written as (
			insert into work_follows (account_id, work_id, state, set_at)
			select $1, id, $3, $4 from target where not is_owner
			on conflict (account_id, work_id) do update set state = excluded.state, set_at = excluded.set_at
		)
		select is_owner from target
	`, account, work, state, s.now()).Scan(&isOwner)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNothingToFollow
	}
	if err != nil {
		return "", fmt.Errorf("set a follow: %w", err)
	}
	if isOwner {
		return "", ErrOwnWork
	}
	return state, nil
}

func (s *Service) FollowOf(ctx context.Context, account, work uuid.UUID) (FollowState, error) {
	var state FollowState
	err := s.pool.QueryRow(ctx, `select state from work_follows where account_id = $1 and work_id = $2`, account, work).Scan(&state)
	if errors.Is(err, pgx.ErrNoRows) {
		return NotFollowing, nil
	}
	if err != nil {
		return "", fmt.Errorf("read a follow: %w", err)
	}
	return state, nil
}
