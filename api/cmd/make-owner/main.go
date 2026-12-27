// Command make-owner makes an existing account the owner of the site
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"

	"github.com/Sillyfrogster/Illarin/api/internal/staff"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	handle := flag.String("handle", "", "the handle of the account to make the owner")
	flag.Parse()
	if err := run(context.Background(), *handle); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context, handle string) error {
	if handle == "" {
		return errors.New("set -handle to the account to make the owner")
	}
	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		return errors.New("DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return fmt.Errorf("connect: %w", err)
	}
	defer pool.Close()

	err = staff.SetOwner(ctx, pool, handle)
	if errors.Is(err, staff.ErrProfileNotFound) {
		return fmt.Errorf("no account uses the handle %q", handle)
	}
	if err != nil {
		return err
	}
	fmt.Printf("%s is the owner\n", handle)
	return nil
}
