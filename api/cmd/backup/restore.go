package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path/filepath"

	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errNotEmpty = errors.New("the database is not empty, so nothing was changed")

// nginx can't read a directory that restic makes
func restore(ctx context.Context, cfg settings, snapshot string, runner commandRunner) error {
	pool, err := pgxpool.New(ctx, cfg.databaseURL)
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer pool.Close()
	var tables int
	if err := pool.QueryRow(ctx, `select count(*) from pg_tables where schemaname in ('public', 'umami')`).Scan(&tables); err != nil {
		return fmt.Errorf("look into the database: %w", err)
	}
	if tables > 0 {
		return errNotEmpty
	}

	workDir, done, err := workspace(cfg)
	if err != nil {
		return err
	}
	defer done()
	if err := unlock(ctx, cfg, runner); err != nil {
		return err
	}
	list, err := fetchRemovals(ctx, cfg, runner, workDir)
	if err != nil {
		return err
	}
	dump, err := fetch(ctx, cfg, runner, backupTag, snapshot, dumpFile, workDir)
	if err != nil {
		return err
	}
	blobsDir := filepath.Join(cfg.uploadsDir, "blobs")
	if err := os.MkdirAll(blobsDir, 0o755); err != nil {
		return fmt.Errorf("make the blob directory: %w", err)
	}
	if err := restic(ctx, cfg, runner,
		"restore", snapshot+":"+blobsDir, "--tag", backupTag, "--target", blobsDir, "--verify",
	); err != nil {
		return fmt.Errorf("restore the files: %w", err)
	}
	if err := loadDump(ctx, cfg, runner, pool, dump); err != nil {
		return err
	}
	return finishRestore(ctx, pool, cfg.uploadsDir, list)
}

// pg_restore doesn't make the role that owns the analytics tables
func loadDump(ctx context.Context, cfg settings, runner commandRunner, pool *pgxpool.Pool, dump string) error {
	var hasRole bool
	if err := pool.QueryRow(ctx, `select exists (select from pg_roles where rolname = 'umami')`).Scan(&hasRole); err != nil {
		return fmt.Errorf("look for the analytics role: %w", err)
	}
	if !hasRole {
		if _, err := pool.Exec(ctx, `create role umami login`); err != nil {
			return fmt.Errorf("make the analytics role: %w", err)
		}
	}
	if err := runner.run(ctx, "pg_restore", []string{
		"--single-transaction", "--exit-on-error", "--dbname=" + cfg.databaseURL, dump,
	}, nil); err != nil {
		return fmt.Errorf("restore the database: %w", err)
	}
	if err := runner.run(ctx, "/app/goose", []string{
		"-dir", "/app/migrations", "postgres", cfg.databaseURL, "up",
	}, nil); err != nil {
		return fmt.Errorf("apply migrations: %w", err)
	}
	return nil
}

func finishRestore(ctx context.Context, pool *pgxpool.Pool, uploadsDir string, list removal.List) error {
	applied, err := staff.Reapply(ctx, pool, list)
	if err != nil {
		return err
	}
	store, err := storage.NewStore(pool, uploadsDir)
	if err != nil {
		return err
	}
	if err := storage.NewCleanup(pool, store).DeleteBlocked(ctx); err != nil {
		return err
	}
	files, err := checkFiles(ctx, pool, uploadsDir)
	if err != nil {
		return err
	}
	log.Printf("restored %d files and applied %d removals made after the backup", files, applied)
	return nil
}

func checkFiles(ctx context.Context, pool *pgxpool.Pool, uploadsDir string) (int, error) {
	rows, err := pool.Query(ctx, `select storage_key, byte_size from blobs`)
	if err != nil {
		return 0, fmt.Errorf("list the files: %w", err)
	}
	type file struct {
		Key  string
		Size int64
	}
	files, err := pgx.CollectRows(rows, pgx.RowToStructByPos[file])
	if err != nil {
		return 0, fmt.Errorf("list the files: %w", err)
	}
	missing := 0
	for _, one := range files {
		info, err := os.Stat(filepath.Join(uploadsDir, filepath.FromSlash(one.Key)))
		if err != nil || info.Size() != one.Size {
			missing++
		}
	}
	if missing > 0 {
		return 0, fmt.Errorf("%d of %d files are missing or cut short", missing, len(files))
	}
	return len(files), nil
}

func fetchRemovals(ctx context.Context, cfg settings, runner commandRunner, workDir string) (removal.List, error) {
	path, err := fetch(ctx, cfg, runner, removalsTag, "latest", removalsFile, workDir)
	if err != nil {
		return removal.List{}, err
	}
	body, err := os.ReadFile(path)
	if err != nil {
		return removal.List{}, fmt.Errorf("read the removals: %w", err)
	}
	var list removal.List
	if err := json.Unmarshal(body, &list); err != nil {
		return removal.List{}, fmt.Errorf("read the removals: %w", err)
	}
	return list, nil
}

// a backup stores the file under a random directory
func fetch(ctx context.Context, cfg settings, runner commandRunner, tag, snapshot, name, workDir string) (string, error) {
	target := filepath.Join(workDir, tag)
	if err := restic(ctx, cfg, runner,
		"restore", snapshot, "--tag", tag, "--include", name, "--target", target,
	); err != nil {
		return "", fmt.Errorf("fetch %s: %w", name, err)
	}
	found := ""
	err := filepath.WalkDir(target, func(path string, entry fs.DirEntry, err error) error {
		if err == nil && entry.Name() == name {
			found = path
			return fs.SkipAll
		}
		return err
	})
	if err != nil || found == "" {
		return "", errors.Join(fmt.Errorf("%s is not in the backup", name), err)
	}
	return found, nil
}
