package main

import (
	"context"
	"flag"
	"fmt"
	"log"

	"github.com/Sillyfrogster/Illarin/api/internal/config"
	"github.com/Sillyfrogster/Illarin/api/internal/format/modules"
	"github.com/Sillyfrogster/Illarin/api/internal/outside"
	"github.com/Sillyfrogster/Illarin/api/internal/postgres"
	"github.com/Sillyfrogster/Illarin/api/internal/storage"
	"github.com/Sillyfrogster/Illarin/api/internal/summary"
	"github.com/Sillyfrogster/Illarin/api/internal/upload"
	"github.com/Sillyfrogster/Illarin/api/internal/work"
)

func main() {
	offline := flag.Bool("offline", false, "skip packs with pictures on other sites")
	flag.Parse()
	if err := run(context.Background(), *offline); err != nil {
		log.Fatalf("The repair stopped: %v", err)
	}
}

func run(ctx context.Context, offline bool) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	cfg.Database.IdleTransactionTimeout = 0
	pool, err := postgres.NewPool(ctx, cfg.Database)
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer pool.Close()
	store, err := storage.NewStore(pool, cfg.UploadsDir)
	if err != nil {
		return err
	}
	registry, err := modules.Registry()
	if err != nil {
		return err
	}
	works := work.NewServiceForSite(pool, registry, store, cfg.ProbeLimits, cfg.SiteURL, 0, 0)
	uploads := upload.NewService(pool, works, outside.NewPictures().Read)
	done, err := uploads.Repair(ctx, offline)
	if err != nil {
		return err
	}
	fmt.Println(report(done))
	filled, err := uploads.FillBlanks(ctx, offline)
	if err != nil {
		return err
	}
	fmt.Printf("Filled blanks in %d versions of works without a file: %d lorebook entries, %d scripts and %d pictures. %d pictures stay links.\n",
		filled.Versions, filled.Entries, filled.Scripts, filled.Pictures, filled.Skipped)
	ranges, err := uploads.FillRanges(ctx)
	if err != nil {
		return err
	}
	fmt.Printf("Read %d number ranges in presets.\n", ranges)
	shown, err := uploads.ShowKeptPictures(ctx)
	if err != nil {
		return err
	}
	fmt.Printf("Added %d pictures from their files to the drafts of %d characters. %d can't be opened and stay in their files.\n",
		shown.Pictures, shown.Works, shown.Unopened)
	_, err = summary.RecomputeStaleFormats(ctx, pool, registry)
	return err
}

func report(done upload.Repaired) string {
	said := fmt.Sprintf("Read %d uploaded files again. Restored %d losses and copied %d pictures.\n",
		done.Files, done.Restored, done.Pictures)
	said += fmt.Sprintf("Left %d alone, edited or restored before.", done.LeftAlone)
	if done.Unread > 0 {
		said += fmt.Sprintf("\n%d files can't be read, so their works are unchanged.", done.Unread)
	}
	if done.Skipped > 0 {
		said += fmt.Sprintf("\nSkipped packs with %d pictures on other sites.", done.Skipped)
	}
	return said
}
