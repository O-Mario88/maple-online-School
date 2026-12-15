package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

func TestRewriteSchoolAssets(t *testing.T) {
	in := map[string]any{
		"avatar": map[string]any{"$asset": "assets/images/mock/pp-mary.png"},
		"nested": []any{
			map[string]any{"cover": map[string]any{"$asset": "assets/images/mock/lib-cover-1.png"}},
		},
	}
	seen := map[string]struct{}{}
	out := rewriteSchoolAssets(in, seen).(map[string]any)
	if out["avatar"] != "/api/v1/site/assets/school/pp-mary.png" {
		t.Fatalf("unexpected rewritten avatar: %v", out["avatar"])
	}
	if len(seen) != 2 {
		t.Fatalf("want 2 collected assets, got %d", len(seen))
	}
}

func TestSeedSchoolAdminSuiteIdempotent(t *testing.T) {
	dbURL := os.Getenv("SEED_SCHOOL_SUITE_DB")
	if dbURL == "" {
		t.Skip("SEED_SCHOOL_SUITE_DB not set")
	}
	ctx := context.Background()
	pool, err := postgres.Open(ctx, dbURL)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	defer pool.Close()
	if err := postgres.Migrate(ctx, pool); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	exported, err := loadPages(filepath.Join("..", "..", "..", ".local", "design-pages.json"))
	if err != nil {
		t.Fatalf("loadPages: %v", err)
	}
	appRoot := filepath.Join("..", "..", "..", "mobile")
	m1, a1, err := seedSchoolAdminSuite(ctx, pool, exported, appRoot)
	if err != nil {
		t.Fatalf("seed 1: %v", err)
	}
	m2, a2, err := seedSchoolAdminSuite(ctx, pool, exported, appRoot)
	if err != nil {
		t.Fatalf("seed 2: %v", err)
	}
	if m1 != 11 || m2 != 11 || a1 < 30 || a2 != a1 {
		t.Errorf("want 11 modules and >=30 assets both runs, got (%d,%d) and (%d,%d)", m1, a1, m2, a2)
	}
}
