// Command load-check puts a busy school day on a local Maple API and reports how it held up (the academic audit's
// check X03): a whole school opening Maple when the bell rings, classes handing in together, teachers marking all at
// once, and report cards and parents' pages together. It makes its own school, so it only runs against this computer
// and a throwaway database.
//
// Usage: JWT_SIGNING_KEY=… go run ./cmd/load-check -db postgres://localhost/maple_load -api http://127.0.0.1:8188
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const longestRun = 60 * time.Minute

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "load-check:", err)
		os.Exit(1)
	}
}

func run() error {
	db := flag.String("db", "", "a throwaway local database whose name has \"load\" in it")
	api := flag.String("api", "http://127.0.0.1:8188", "the API running on that database, on this computer")
	only := flag.String("only", "", "the parts to run, by first word and comma-separated: bell,hand-in,marking,reports")
	streams := flag.Int("streams", 20, "classes of 50 learners in the school")
	flag.Parse()
	key := os.Getenv("JWT_SIGNING_KEY")
	if key == "" {
		return errors.New("JWT_SIGNING_KEY is not set: use the key the API was started with")
	}
	if err := safeTarget(*db, *api); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), longestRun)
	defer cancel()
	pool, err := pgxpool.New(ctx, *db)
	if err != nil {
		return fmt.Errorf("open the database: %w", err)
	}
	defer pool.Close()
	s, err := buildSchool(ctx, pool, *streams)
	if err != nil {
		return fmt.Errorf("make the school: %w", err)
	}
	fmt.Printf("School %d: %d learners in %d classes, %d teachers, %d parents\n", s.id, len(s.learners), len(s.classes), len(s.teachers), len(s.parents))
	tokens := &identity.TokenIssuer{SigningKey: []byte(key), AccessTTL: time.Hour, RefreshTTL: time.Hour}
	d := &day{school: s, pool: pool, client: newClient(*api, tokens)}
	return d.run(ctx, *only)
}

// safeTarget refuses anything but this computer and a database made to be thrown away.
func safeTarget(db, api string) error {
	target, err := url.Parse(db)
	if err != nil {
		return fmt.Errorf("read -db: %w", err)
	}
	if !thisComputer(target.Hostname()) || !strings.Contains(target.Path, "load") {
		return errors.New("-db must be on this computer, with \"load\" in the database's name")
	}
	server, err := url.Parse(api)
	if err != nil {
		return fmt.Errorf("read -api: %w", err)
	}
	if !thisComputer(server.Hostname()) {
		return errors.New("-api must be on this computer")
	}
	return nil
}

func thisComputer(host string) bool {
	return host == "localhost" || net.ParseIP(host).IsLoopback()
}
