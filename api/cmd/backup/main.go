package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/health"
	"github.com/Sillyfrogster/Illarin/api/internal/removal"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const backupLockName = "illarin-backup:blob-deletion"

type settings struct {
	databaseURL    string
	uploadsDir     string
	workDir        string
	repository     string
	passwordFile   string
	keepDays       int
	commandTimeout time.Duration
}

type commandRunner interface {
	run(context.Context, string, []string, []string) error
}

type lockSession interface {
	acquire(context.Context) (func() error, error)
}

type processRunner struct{}

func (processRunner) run(ctx context.Context, name string, args, environment []string) error {
	command := exec.CommandContext(ctx, name, args...)
	command.Env = append(os.Environ(), environment...)
	var said bytes.Buffer
	command.Stdout = os.Stdout
	command.Stderr = io.MultiWriter(os.Stderr, &said)
	if err := command.Run(); err != nil {
		lines := strings.Split(strings.TrimSpace(said.String()), "\n")
		return fmt.Errorf("run %s: %w: %s", name, err, lines[len(lines)-1])
	}
	return nil
}

type postgresLock struct {
	databaseURL string
}

func (l postgresLock) acquire(ctx context.Context) (func() error, error) {
	connection, err := pgx.Connect(ctx, l.databaseURL)
	if err != nil {
		return nil, fmt.Errorf("connect for backup lock: %w", err)
	}

	var locked int
	if err := connection.QueryRow(ctx, `select 1 from pg_advisory_lock(hashtextextended($1, 0))`, backupLockName).Scan(&locked); err != nil {
		_ = connection.Close(context.Background())
		return nil, fmt.Errorf("take backup lock: %w", err)
	}

	return func() error {
		closeContext, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_, unlockErr := connection.Exec(closeContext,
			`select pg_advisory_unlock(hashtextextended($1, 0))`, backupLockName)
		closeErr := connection.Close(closeContext)
		if err := errors.Join(unlockErr, closeErr); err != nil {
			return fmt.Errorf("release backup lock: %w", err)
		}
		return nil
	}, nil
}

func main() {
	err := run()
	if len(os.Args) > 1 {
		tellStaff(os.Getenv("DATABASE_URL"), os.Args[1], err)
	}
	if err != nil {
		log.Printf("%s failed: %v", strings.Join(os.Args[1:], " "), err)
		os.Exit(1)
	}
}

var failures = map[string]string{
	"run":      "The backup failed.",
	"check":    "The stored backups did not pass their check.",
	"removals": "The list of what was erased wasn't copied.",
}

// tellStaff records how it went, so the staff pages show it and a failure sends an alert
func tellStaff(databaseURL, action string, failed error) {
	what, told := failures[action]
	if !told || failed == nil && action != "run" {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		log.Print("the result was not recorded: could not reach the database")
		return
	}
	defer pool.Close()
	running := health.NewService(pool, health.Disk{})
	if failed == nil {
		err = running.BackupDone(ctx)
	} else {
		err = running.BackupFailed(ctx, what, failed)
	}
	if err != nil {
		log.Printf("the result was not recorded: %v", err)
	}
}

var errUsage = errors.New("usage: backup <run|init|check|removals|restore [snapshot]>")

func run() error {
	if len(os.Args) < 2 || len(os.Args) > 3 || len(os.Args) == 3 && os.Args[1] != "restore" {
		return errUsage
	}
	load := loadSettings
	if os.Args[1] == "init" || os.Args[1] == "check" {
		load = loadResticSettings
	}
	cfg, err := load(os.Getenv)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), cfg.commandTimeout)
	defer cancel()

	runner := processRunner{}
	switch os.Args[1] {
	case "run":
		return takeBackup(ctx, cfg, postgresLock{databaseURL: cfg.databaseURL}, runner)
	case "init":
		if err := restic(ctx, cfg, runner, "init"); err != nil {
			return err
		}
		return storeRemovals(ctx, cfg, runner, removal.List{})
	case "check":
		if err := unlock(ctx, cfg, runner); err != nil {
			return err
		}
		return restic(ctx, cfg, runner, "check")
	case "removals":
		return copyRemovals(ctx, cfg, runner)
	case "restore":
		snapshot := "latest"
		if len(os.Args) == 3 {
			snapshot = os.Args[2]
		}
		return restore(ctx, cfg, snapshot, runner)
	default:
		return errUsage
	}
}

func loadSettings(get func(string) string) (settings, error) {
	cfg, err := loadResticSettings(get)
	if err != nil {
		return settings{}, err
	}

	cfg.databaseURL = strings.TrimSpace(get("DATABASE_URL"))
	cfg.uploadsDir = strings.TrimSpace(get("UPLOADS_DIR"))
	for name, value := range map[string]string{
		"DATABASE_URL": cfg.databaseURL,
		"UPLOADS_DIR":  cfg.uploadsDir,
	} {
		if value == "" {
			return settings{}, fmt.Errorf("%s is required", name)
		}
	}

	return cfg, nil
}

func loadResticSettings(get func(string) string) (settings, error) {
	keepDays := 30
	if value := strings.TrimSpace(get("RESTIC_KEEP_DAYS")); value != "" {
		parsed, err := strconv.Atoi(value)
		if err != nil || parsed < 1 {
			return settings{}, errors.New("RESTIC_KEEP_DAYS must be a positive number")
		}
		keepDays = parsed
	}

	commandTimeout := 12 * time.Hour
	if value := strings.TrimSpace(get("BACKUP_TIMEOUT")); value != "" {
		parsed, err := time.ParseDuration(value)
		if err != nil || parsed <= 0 {
			return settings{}, errors.New("BACKUP_TIMEOUT must be a positive duration")
		}
		commandTimeout = parsed
	}

	cfg := settings{
		workDir:        strings.TrimSpace(get("BACKUP_WORK_DIR")),
		repository:     strings.TrimSpace(get("RESTIC_REPOSITORY")),
		passwordFile:   strings.TrimSpace(get("RESTIC_PASSWORD_FILE")),
		keepDays:       keepDays,
		commandTimeout: commandTimeout,
	}
	if cfg.workDir == "" {
		cfg.workDir = "/backup-work"
	}

	required := map[string]string{
		"RESTIC_REPOSITORY":    cfg.repository,
		"RESTIC_PASSWORD_FILE": cfg.passwordFile,
	}
	for name, value := range required {
		if value == "" {
			return settings{}, fmt.Errorf("%s is required", name)
		}
	}

	return cfg, nil
}

func takeBackup(ctx context.Context, cfg settings, locker lockSession, runner commandRunner) error {
	blobsDir := filepath.Join(cfg.uploadsDir, "blobs")
	if info, err := os.Stat(blobsDir); err != nil {
		return fmt.Errorf("read blob directory: %w", err)
	} else if !info.IsDir() {
		return errors.New("blob path is not a directory")
	}

	if err := unlock(ctx, cfg, runner); err != nil {
		return err
	}
	if err := restic(ctx, cfg, runner, "snapshots", "--latest", "1"); err != nil {
		return fmt.Errorf("check backup repository: %w", err)
	}

	workDir, done, err := workspace(cfg)
	if err != nil {
		return err
	}
	defer done()

	release, err := locker.acquire(ctx)
	if err != nil {
		return err
	}
	locked := true
	defer func() {
		if locked {
			_ = release()
		}
	}()

	dumpPath := filepath.Join(workDir, dumpFile)
	if err := runner.run(ctx, "pg_dump", []string{
		"--format=custom",
		"--no-owner",
		"--no-privileges",
		"--file=" + dumpPath,
		"--dbname=" + cfg.databaseURL,
	}, nil); err != nil {
		return fmt.Errorf("dump database: %w", err)
	}

	if err := restic(ctx, cfg, runner,
		"backup",
		"--tag", backupTag,
		"--host", "illarin",
		dumpPath,
		blobsDir,
	); err != nil {
		return fmt.Errorf("store backup: %w", err)
	}

	releaseErr := release()
	locked = false
	if releaseErr != nil {
		return releaseErr
	}

	if err := restic(ctx, cfg, runner,
		"forget",
		"--tag", backupTag,
		"--group-by", "tags",
		"--keep-within", strconv.Itoa(cfg.keepDays)+"d",
		"--prune",
	); err != nil {
		return fmt.Errorf("apply backup retention: %w", err)
	}

	return nil
}

func workspace(cfg settings) (string, func(), error) {
	if err := os.MkdirAll(cfg.workDir, 0o700); err != nil {
		return "", nil, fmt.Errorf("make backup work directory: %w", err)
	}
	directory, err := os.MkdirTemp(cfg.workDir, "illarin-")
	if err != nil {
		return "", nil, fmt.Errorf("make backup workspace: %w", err)
	}
	return directory, func() { _ = os.RemoveAll(directory) }, nil
}

// the backup and the removals run on separate timers
func restic(ctx context.Context, cfg settings, runner commandRunner, args ...string) error {
	return runner.run(ctx, "restic", append(args, "--retry-lock", "30m"), resticEnvironment(cfg))
}

// restic only removes locks older than 30 minutes
func unlock(ctx context.Context, cfg settings, runner commandRunner) error {
	if err := restic(ctx, cfg, runner, "unlock"); err != nil {
		return fmt.Errorf("clear old locks: %w", err)
	}
	return nil
}

func resticEnvironment(cfg settings) []string {
	return []string{
		"RESTIC_REPOSITORY=" + cfg.repository,
		"RESTIC_PASSWORD_FILE=" + cfg.passwordFile,
	}
}
