package main

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"slices"
	"testing"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/Sillyfrogster/Illarin/api/internal/testdb"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type listReader struct {
	stored []removal.List
	broken bool
}

func (r *listReader) run(_ context.Context, _ string, args, _ []string) error {
	if args[0] != "backup" {
		return nil
	}
	if r.broken {
		return errors.New("refused")
	}
	path := args[slices.Index(args, "--host")+2]
	body, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var list removal.List
	if err := json.Unmarshal(body, &list); err != nil {
		return err
	}
	r.stored = append(r.stored, list)
	return nil
}

func TestRemovalCopiedOnce(t *testing.T) {
	t.Parallel()
	pool := testdb.Connect(t)
	cfg := testSettings(t.TempDir(), t.TempDir())
	cfg.databaseURL = pool.Config().ConnString()
	account, since := uuid.New(), time.Now()
	err := pgx.BeginFunc(t.Context(), pool, func(tx pgx.Tx) error {
		return removal.Record(t.Context(), tx, removal.Removal{
			ID: account, Kind: removal.Account, State: removal.Closing, ClosingSince: &since,
		})
	})
	if err != nil {
		t.Fatal(err)
	}
	reader := &listReader{broken: true}
	if err := copyRemovals(t.Context(), cfg, reader); err == nil {
		t.Fatal("a failed copy was reported as done")
	}
	reader.broken = false
	for range 2 {
		if err := copyRemovals(t.Context(), cfg, reader); err != nil {
			t.Fatal(err)
		}
	}
	if len(reader.stored) != 1 || len(reader.stored[0].Removals) != 1 || reader.stored[0].Removals[0].ID != account {
		t.Fatalf("stored %+v, want the account once", reader.stored)
	}
}
