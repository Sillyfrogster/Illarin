package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/Sillyfrogster/Illarin/api/internal/account"
	"github.com/Sillyfrogster/Illarin/api/internal/alert"
	"github.com/Sillyfrogster/Illarin/api/internal/api"
	"github.com/Sillyfrogster/Illarin/api/internal/block/edit"
	"github.com/Sillyfrogster/Illarin/api/internal/blog"
	"github.com/Sillyfrogster/Illarin/api/internal/config"
	"github.com/Sillyfrogster/Illarin/api/internal/connect"
	"github.com/Sillyfrogster/Illarin/api/internal/discord"
	"github.com/Sillyfrogster/Illarin/api/internal/download"
	"github.com/Sillyfrogster/Illarin/api/internal/failure"
	"github.com/Sillyfrogster/Illarin/api/internal/format/modules"
	"github.com/Sillyfrogster/Illarin/api/internal/health"
	"github.com/Sillyfrogster/Illarin/api/internal/integration"
	"github.com/Sillyfrogster/Illarin/api/internal/limit"
	mediaproc "github.com/Sillyfrogster/Illarin/api/internal/media"
	"github.com/Sillyfrogster/Illarin/api/internal/notify"
	"github.com/Sillyfrogster/Illarin/api/internal/page"
	"github.com/Sillyfrogster/Illarin/api/internal/postgres"
	"github.com/Sillyfrogster/Illarin/api/internal/secrets"
	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/version"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
	"github.com/gin-gonic/gin"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	signalContext, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	runtimeContext, cancelRuntime := context.WithCancel(signalContext)
	defer cancelRuntime()

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("config: %w", err)
	}

	pool, err := postgres.NewPool(runtimeContext, cfg.Database)
	if err != nil {
		return fmt.Errorf("database: %w", err)
	}
	defer pool.Close()
	if err := pool.Ping(runtimeContext); err != nil {
		return fmt.Errorf("database ping: %w", err)
	}

	failures := failure.NewService(pool)
	running := health.NewService(pool, health.Disk{Path: cfg.UploadsDir, Reserve: cfg.StorageFreeSpaceReserveBytes})
	blob, err := storage.NewStoreWithCapacity(pool, cfg.UploadsDir, storage.Capacity{
		FreeSpaceReserveBytes: cfg.StorageFreeSpaceReserveBytes,
		MaximumBlobWriteBytes: max(cfg.MaxUploadBytes, int64(cfg.ProbeLimits.MaxEntryBytes), upload.CharXMaxBytes),
	})
	if err != nil {
		return fmt.Errorf("storage: %w", err)
	}

	registry, err := modules.Registry()
	if err != nil {
		return err
	}

	svc := work.NewServiceForSite(
		pool, registry, blob, cfg.ProbeLimits, cfg.SiteURL, cfg.AccountStorageCapBytes,
	)
	uploads := upload.NewService(pool, svc)
	recomputed, err := summary.RecomputeStaleFormats(runtimeContext, pool, registry)
	if err != nil {
		return fmt.Errorf("export summaries: %w", err)
	}
	if recomputed > 0 {
		log.Printf("recomputed the export summary for %d works", recomputed)
	}
	remeasured, err := summary.RecomputeStaleFilters(runtimeContext, pool, registry)
	if err != nil {
		return fmt.Errorf("facet summaries: %w", err)
	}
	if remeasured > 0 {
		log.Printf("recomputed the facet summary for %d works", remeasured)
	}
	var background sync.WaitGroup
	background.Add(2)
	go func() {
		defer background.Done()
		uploads.RunUploadWorkers(runtimeContext, cfg.UploadWorkers, failures.Job("Finishing an upload failed."))
	}()
	go func() {
		defer background.Done()
		storage.NewCleanup(pool, blob).RunCleanup(runtimeContext, failures.Job("Clearing out old files failed."))
	}()
	defer func() {
		cancelRuntime()
		background.Wait()
	}()
	var verificationSender account.EmailSender = account.NewLogVerificationSender(log.Default())
	if cfg.Microsoft365.ClientID != "" {
		verificationSender, err = account.NewMicrosoftGraphSender(account.MicrosoftGraphSettings{
			TenantID:     cfg.Microsoft365.TenantID,
			ClientID:     cfg.Microsoft365.ClientID,
			ClientSecret: cfg.Microsoft365.ClientSecret,
			Mailbox:      cfg.Microsoft365.Mailbox,
		})
		if err != nil {
			return fmt.Errorf("Microsoft 365 email: %w", err)
		}
	} else if cfg.SMTP.Address != "" {
		verificationSender, err = account.NewSMTPSender(account.SMTPSettings{
			Address:  cfg.SMTP.Address,
			From:     cfg.SMTP.From,
			Username: cfg.SMTP.Username,
			Password: cfg.SMTP.Password,
		})
		if err != nil {
			return fmt.Errorf("verification email: %w", err)
		}
	}
	verificationSender = running.Watch(verificationSender)
	var discordProvider account.DiscordProvider
	if cfg.Discord.ClientID != "" {
		discordProvider, err = discord.NewClient(discord.DefaultConfig(
			cfg.Discord.ClientID,
			cfg.Discord.ClientSecret,
			strings.TrimRight(cfg.SiteURL, "/")+"/api/v1/auth/discord/callback",
		), nil)
		if err != nil {
			return fmt.Errorf("Discord sign-in: %w", err)
		}
	}
	images := mediaproc.NewLibrary(blob, mediaproc.NewProcessor(mediaproc.DefaultLimits()), 1)
	sealing, err := secrets.NewKey(cfg.IntegrationSecretKey)
	if err != nil {
		return fmt.Errorf("integration secret key: %w", err)
	}
	accounts := account.NewService(pool, verificationSender, discordProvider, images, sealing, cfg.SiteURL)
	background.Add(1)
	go func() {
		defer background.Done()
		accounts.RunRemoval(runtimeContext, failures.Job("Deleting a closed account failed."))
	}()
	integrations := integration.NewService(pool, sealing, &http.Client{Timeout: 10 * time.Second}, cfg.SiteURL)
	alerts := alert.NewService(
		pool, sealing, &http.Client{Timeout: 10 * time.Second}, verificationSender, cfg.SiteURL,
	)
	background.Add(1)
	go func() {
		defer background.Done()
		alerts.Run(runtimeContext, failures.Job("Sending an alert to staff failed."))
	}()
	posts := blog.NewService(pool, images, integrations, cfg.SiteURL)
	versions := version.NewService(pool, svc)
	versions.OnPublished(integrations.Announce, version.TellFollowers)
	githubReleases := upload.NewGitHubReleases(uploads, versions, cfg.LinkingHMACKey)
	background.Add(1)
	go func() {
		defer background.Done()
		githubReleases.Run(runtimeContext, failures.Job("Checking GitHub for releases failed."))
	}()
	pages := page.NewService(pool, svc)
	pages.OnFirstPublication(integrations.AnnounceFirst)
	limits := limit.NewService(pool, cfg.LinkingHMACKey)
	apps := connect.NewApps(pool, cfg.SiteURL, cfg.LinkingHMACKey, limits)
	sends := connect.NewSends(pool, svc, apps, connect.DefaultSettings())
	notifications := notify.NewService(pool, svc, accounts, sends)
	background.Add(7)
	go func() {
		defer background.Done()
		staff.NewService(svc).RunRollup(runtimeContext, failures.Job("Adding up the daily totals failed."))
	}()
	go func() {
		defer background.Done()
		notifications.RunFanOut(runtimeContext, failures.Job("Sending notifications failed."))
	}()
	go func() {
		defer background.Done()
		notifications.RunCleanup(runtimeContext, failures.Job("Clearing out old notifications failed."))
	}()
	go func() {
		defer background.Done()
		integrations.RunAnnouncements(runtimeContext, failures.Job("Posting to Discord failed."))
	}()
	go func() {
		defer background.Done()
		sends.RunCleanup(runtimeContext, failures.Job("Clearing out old sends failed."))
	}()
	go func() {
		defer background.Done()
		posts.RunScheduler(runtimeContext, failures.Job("Publishing a scheduled post failed."))
	}()
	go func() {
		defer background.Done()
		posts.RunRecovery(runtimeContext, failures.Job("Clearing out old blog drafts failed."))
	}()

	background.Add(3)
	go func() {
		defer background.Done()
		limits.Run(runtimeContext, failures.Job("Clearing old limits failed."))
	}()
	go func() {
		defer background.Done()
		failures.Run(runtimeContext, failures.Job("Clearing out old errors failed."))
	}()
	go func() {
		defer background.Done()
		running.Run(runtimeContext, failures.Job("Checking backups and the disk failed."))
	}()

	r := gin.New()
	r.Use(api.Recovery(log.Default()))
	parts := services{
		Works:          svc,
		Pages:          pages,
		Blocks:         edit.NewService(pool, svc),
		Versions:       versions,
		Uploads:        uploads,
		GitHubReleases: githubReleases,
		Downloads:      download.NewService(pool, svc),
		Accounts:       accounts,
		Apps:           apps,
		Sends:          sends,
		Blog:           posts,
		Integrations:   integrations,
		Alerts:         alerts,
		Failures:       failures,
		Health:         running,
		Limits:         limits,
		Notifications:  notifications,
		MaxUploadBytes: cfg.MaxUploadBytes,
	}
	ready := func(ctx context.Context) error {
		if err := pool.Ping(ctx); err != nil {
			return err
		}
		for _, directory := range []string{"blobs", "image-cache"} {
			info, err := os.Stat(filepath.Join(cfg.UploadsDir, directory))
			if err != nil {
				return err
			}
			if !info.IsDir() {
				return fmt.Errorf("%s is not a directory", directory)
			}
		}
		return nil
	}
	if err := registerRoutes(r, parts, cfg.Deadlines, ready); err != nil {
		return fmt.Errorf("routes: %w", err)
	}

	server := newServer(":"+cfg.Port, r, cfg.Server)
	log.Printf("listening on %s", server.Addr)
	serverError := make(chan error, 1)
	go func() { serverError <- server.ListenAndServe() }()

	select {
	case err := <-serverError:
		cancelRuntime()
		background.Wait()
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return fmt.Errorf("server: %w", err)
	case <-signalContext.Done():
		log.Print("shutting down")
		shutdownContext, cancelShutdown := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancelShutdown()
		shutdownError := server.Shutdown(shutdownContext)
		cancelRuntime()
		background.Wait()
		if shutdownError != nil {
			_ = server.Close()
			return fmt.Errorf("server shutdown: %w", shutdownError)
		}
		return nil
	}
}
