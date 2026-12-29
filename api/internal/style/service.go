package style

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	maxNameRunes  = 40
	maxStyleBytes = 8 << 10
)

var (
	ErrName     = errors.New("the name is empty or too long")
	ErrStyle    = errors.New("the style is not an object or is too large")
	ErrFull     = errors.New("every slot is used")
	ErrLocked   = errors.New("the style is locked")
	ErrNotFound = errors.New("no such style")
)

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

func (s *Service) List(ctx context.Context, owner uuid.UUID) (SavedStyles, error) {
	var found SavedStyles
	if err := s.pool.QueryRow(ctx, `select style_slots($1)`, owner).Scan(&found.Slots); err != nil {
		return SavedStyles{}, fmt.Errorf("count style slots: %w", err)
	}
	rows, err := s.pool.Query(ctx, `
		select id, name, style, for_new, locked from held_styles where user_id = $1 order by created_at, id
	`, owner)
	if err != nil {
		return SavedStyles{}, fmt.Errorf("list saved styles: %w", err)
	}
	if found.Styles, err = pgx.CollectRows(rows, pgx.RowToStructByPos[SavedStyle]); err != nil {
		return SavedStyles{}, fmt.Errorf("list saved styles: %w", err)
	}
	return found, nil
}

func (s *Service) Save(ctx context.Context, owner uuid.UUID, asked SaveStyleRequest) error {
	name, err := checkedName(asked.Name)
	if err != nil {
		return err
	}
	if err := checkStyle(asked.Style); err != nil {
		return err
	}
	return s.change(ctx, owner, func(tx pgx.Tx) error {
		var full bool
		if err := tx.QueryRow(ctx, `
			select count(*) >= style_slots($1) from saved_styles where user_id = $1
		`, owner).Scan(&full); err != nil {
			return err
		}
		if full {
			return ErrFull
		}
		_, err := tx.Exec(ctx, `
			insert into saved_styles (id, user_id, name, style) values ($1, $2, $3, $4)
		`, asked.ID, owner, name, asked.Style)
		return err
	})
}

func (s *Service) Change(ctx context.Context, owner, id uuid.UUID, asked ChangeStyleRequest) error {
	if asked.Name != nil {
		name, err := checkedName(*asked.Name)
		if err != nil {
			return err
		}
		asked.Name = &name
	}
	if asked.Style != nil {
		if err := checkStyle(asked.Style); err != nil {
			return err
		}
	}
	return s.change(ctx, owner, func(tx pgx.Tx) error {
		var locked bool
		err := tx.QueryRow(ctx, `select locked from held_styles where id = $1 and user_id = $2`, id, owner).Scan(&locked)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if locked {
			return ErrLocked
		}
		if asked.ForNew != nil && *asked.ForNew {
			if _, err := tx.Exec(ctx, `update saved_styles set for_new = false where user_id = $1 and for_new`, owner); err != nil {
				return err
			}
		}
		_, err = tx.Exec(ctx, `
			update saved_styles set name = coalesce($2, name), style = coalesce($3::jsonb, style), for_new = coalesce($4, for_new)
			 where id = $1
		`, id, asked.Name, asked.Style, asked.ForNew)
		return err
	})
}

func (s *Service) Delete(ctx context.Context, owner, id uuid.UUID) error {
	gone, err := s.pool.Exec(ctx, `delete from saved_styles where id = $1 and user_id = $2`, id, owner)
	if err != nil {
		return fmt.Errorf("delete a saved style: %w", err)
	}
	if gone.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// nil when new works start plain
func ForNew(ctx context.Context, tx pgx.Tx, owner uuid.UUID) (json.RawMessage, error) {
	var style json.RawMessage
	err := tx.QueryRow(ctx, `select style from held_styles where user_id = $1 and for_new and not locked`, owner).Scan(&style)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("read the style for new works: %w", err)
	}
	return style, nil
}

// two saves at once could pass the slot limit
func (s *Service) change(ctx context.Context, owner uuid.UUID, make func(pgx.Tx) error) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `select from users where id = $1 for no key update`, owner); err != nil {
			return err
		}
		return make(tx)
	})
	if err != nil {
		return fmt.Errorf("save a style: %w", err)
	}
	return nil
}

func checkedName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > maxNameRunes {
		return "", ErrName
	}
	return name, nil
}

func checkStyle(style json.RawMessage) error {
	if len(style) == 0 || len(style) > maxStyleBytes || style[0] != '{' {
		return ErrStyle
	}
	return nil
}
