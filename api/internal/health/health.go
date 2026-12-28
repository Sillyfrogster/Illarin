// Package health watches backups, account emails and the disk, and alerts staff when one needs them
package health

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/db"
	"github.com/Sillyfrogster/Illarin/api/internal/failure"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sys/unix"
)

const (
	checkEvery   = 10 * time.Minute
	backupLate   = 13 * time.Hour
	copyLate     = time.Hour
	emailFails   = 3
	diskFullAt   = 90
	overview     = "/staff"
	errorsPage   = "/staff/errors"
	backupRecord = "backup"
	emailRecord  = "email"
)

// Disk is where files are kept, and the free space below which uploads stop
type Disk struct {
	Path    string
	Reserve int64
}

type Service struct {
	pool     *pgxpool.Pool
	failures *failure.Service
	disk     Disk
	started  time.Time
}

func NewService(pool *pgxpool.Pool, disk Disk) *Service {
	return &Service{pool: pool, failures: failure.NewService(pool), disk: disk, started: time.Now()}
}

func (s *Service) Read(ctx context.Context) (Health, error) {
	now := Health{Since: s.started}
	var fails, mailFails int
	if err := s.pool.QueryRow(ctx, `
		select backup.good_at, backup.fails, email.good_at, email.fails
		  from health backup, health email where backup.name = 'backup' and email.name = 'email'
	`).Scan(&now.Backup, &fails, &now.Email, &mailFails); err != nil {
		return Health{}, fmt.Errorf("read how it is running: %w", err)
	}
	now.BackupFailed = fails > 0
	now.BackupLate = now.Backup == nil || time.Since(*now.Backup) > backupLate
	now.EmailFailing = mailFails > 0
	var err error
	if now.DiskUsed, now.DiskLow, err = s.disk.read(); err != nil {
		return Health{}, err
	}
	now.Errors, err = s.failures.Today(ctx)
	return now, err
}

func (d Disk) read() (used int, low bool, err error) {
	var disk unix.Statfs_t
	if err := unix.Statfs(d.Path, &disk); err != nil {
		return 0, false, fmt.Errorf("read the disk: %w", err)
	}
	if disk.Blocks == 0 {
		return 0, false, errors.New("read the disk: it has no size")
	}
	used = int(100 - disk.Bavail*100/disk.Blocks)
	free := int64(disk.Bavail) * int64(disk.Bsize)
	return used, used >= diskFullAt || free < 2*d.Reserve, nil
}

// Run looks for a late backup and a full disk until the context ends
func (s *Service) Run(ctx context.Context, onError func(error)) {
	ticker := time.NewTicker(checkEvery)
	defer ticker.Stop()
	for {
		if err := s.Check(ctx); err != nil && ctx.Err() == nil {
			onError(err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) Check(ctx context.Context) error {
	now, err := s.Read(ctx)
	if err != nil {
		return err
	}
	if now.BackupLate {
		line := "There has never been a backup."
		if now.Backup != nil {
			line = "The last one finished " + now.Backup.UTC().Format("Jan 2 at 15:04") + " UTC."
		}
		if err := s.warn(ctx, s.pool, "backup late", "The backup is late", line, overview); err != nil {
			return err
		}
	}
	var uncopied bool
	if err := s.pool.QueryRow(ctx, `
		select exists (select from removals where not copied and changed_at < now() - $1::interval)
	`, copyLate).Scan(&uncopied); err != nil {
		return fmt.Errorf("look for removals not copied: %w", err)
	}
	if uncopied {
		if err := s.warn(ctx, s.pool, "removals late", "The list of what was erased isn't being copied",
			"Restoring a backup now would bring back an erased work or a closed account.", overview); err != nil {
			return err
		}
	}
	if now.DiskLow {
		line := fmt.Sprintf("It is %d%% full. Uploads stop when it runs out.", now.DiskUsed)
		return s.warn(ctx, s.pool, "disk", "The disk is nearly full", line, overview)
	}
	return nil
}

func (s *Service) BackupDone(ctx context.Context) error { return s.good(ctx, backupRecord) }

func (s *Service) BackupFailed(ctx context.Context, what string, failed error) error {
	s.failures.Note(ctx, api.Failure{What: what, Place: "Backup", Err: failed})
	return s.bad(ctx, backupRecord, 1, "backup failed", strings.TrimSuffix(what, "."), "The reason is on the errors page.")
}

func (s *Service) emailed(ctx context.Context, failed error) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	var err error
	if failed == nil {
		err = s.good(ctx, emailRecord)
	} else {
		s.failures.Note(ctx, api.Failure{What: "An email wasn't sent.", Place: "Email", Err: failed})
		err = s.bad(ctx, emailRecord, emailFails, "email", "Emails aren't sending",
			fmt.Sprintf("The last %d or more failed. Nobody can sign up or reset a password by email.", emailFails))
	}
	if err != nil {
		s.failures.Note(ctx, api.Failure{What: "An email's result was not recorded.", Place: "Email", Err: err})
	}
}

func (s *Service) good(ctx context.Context, name string) error {
	if _, err := s.pool.Exec(ctx, `update health set good_at = now(), fails = 0 where name = $1`, name); err != nil {
		return fmt.Errorf("record that %s worked: %w", name, err)
	}
	return nil
}

func (s *Service) bad(ctx context.Context, name string, enough int, key, title, line string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var fails int
		if err := tx.QueryRow(ctx, `
			update health set bad_at = now(), fails = fails + 1 where name = $1 returning fails
		`, name).Scan(&fails); err != nil {
			return fmt.Errorf("record that %s failed: %w", name, err)
		}
		if fails < enough {
			return nil
		}
		return s.warn(ctx, tx, key, title, line, errorsPage)
	})
}

func (s *Service) warn(ctx context.Context, q db.DBTX, key, title, line, path string) error {
	return alert.Queue(ctx, q, alert.Alert{Kind: alert.Trouble, Key: key, Title: title, Line: line, Path: path})
}
