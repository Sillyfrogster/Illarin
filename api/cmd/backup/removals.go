package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	backupTag    = "illarin"
	removalsTag  = "removals"
	removalsFile = "removals.json"
	dumpFile     = "database.dump"
)

func copyRemovals(ctx context.Context, cfg settings, runner commandRunner) error {
	pool, err := pgxpool.New(ctx, cfg.databaseURL)
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer pool.Close()
	waiting, err := removal.Waiting(ctx, pool)
	if err != nil || !waiting {
		return err
	}
	list, err := removal.Read(ctx, pool)
	if err != nil {
		return err
	}
	if err := storeRemovals(ctx, cfg, runner, list); err != nil {
		return err
	}
	return removal.MarkCopied(ctx, pool, list)
}

func storeRemovals(ctx context.Context, cfg settings, runner commandRunner, list removal.List) error {
	workDir, done, err := workspace(cfg)
	if err != nil {
		return err
	}
	defer done()
	if err := unlock(ctx, cfg, runner); err != nil {
		return err
	}
	body, err := json.Marshal(list)
	if err != nil {
		return fmt.Errorf("write the removals: %w", err)
	}
	path := filepath.Join(workDir, removalsFile)
	if err := os.WriteFile(path, body, 0o600); err != nil {
		return fmt.Errorf("write the removals: %w", err)
	}
	if err := restic(ctx, cfg, runner,
		"backup", "--tag", removalsTag, "--host", "illarin", path,
	); err != nil {
		return fmt.Errorf("store the removals: %w", err)
	}
	if err := restic(ctx, cfg, runner,
		"forget", "--tag", removalsTag, "--group-by", "tags", "--keep-last", "1",
	); err != nil {
		return fmt.Errorf("let go of older removals: %w", err)
	}
	return nil
}
