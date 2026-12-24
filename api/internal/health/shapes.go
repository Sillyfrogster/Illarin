package health

import "time"

// Health is whether the site is running: Since is when the server last started
type Health struct {
	Since        time.Time  `json:"since"`
	Backup       *time.Time `json:"backup"`
	BackupFailed bool       `json:"backupFailed"`
	BackupLate   bool       `json:"backupLate"`
	Email        *time.Time `json:"email"`
	EmailFailing bool       `json:"emailFailing"`
	DiskUsed     int        `json:"diskUsed"`
	DiskLow      bool       `json:"diskLow"`
	Errors       int        `json:"errors"`
}
