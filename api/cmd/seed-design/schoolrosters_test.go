package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

func TestSchoolRosterFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"roster": {
			"file": { "name": "Primary 4 Students.csv", "size": "12,450 KB", "rows": 320 },
			"mapping": [["First Name", "First Name"]],
			"summary": { "total": 320, "ready": 280, "review": 32, "duplicates": 8, "missing": 0 },
			"rows": [
				{ "n": 1, "first": "Daniel", "last": "Okello", "cls": "P4A", "dob": "2015-03-12", "gender": "Male", "phone": "+256 772 123 456", "email": "daniel.okello@gmail.com", "status": "Ready" }
			],
			"recent": [
				{ "name": "Primary 4 Students.csv", "when": "Today, 10:24 AM", "status": "Completed", "detail": "120 records" }
			]
		}
	}`)
	got, err := schoolRosterFromExport(raw)
	if err != nil {
		t.Fatalf("schoolRosterFromExport: %v", err)
	}
	if len(got.Rows) != 1 || got.Summary.Total != 320 {
		t.Fatalf("unexpected seed: %+v", got)
	}
}

func TestSeedSchoolRostersIdempotent(t *testing.T) {
	dbURL := os.Getenv("SEED_SCHOOL_ROSTERS_DB")
	if dbURL == "" {
		t.Skip("SEED_SCHOOL_ROSTERS_DB not set")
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
	r1, h1, err := seedSchoolRosters(ctx, pool, exported)
	if err != nil {
		t.Fatalf("seed 1: %v", err)
	}
	r2, h2, err := seedSchoolRosters(ctx, pool, exported)
	if err != nil {
		t.Fatalf("seed 2: %v", err)
	}
	if r1 != 7 || r2 != 7 || h1 != 3 || h2 != 3 {
		t.Errorf("want 7 rows and 3 history entries both runs, got (%d,%d) and (%d,%d)", r1, h1, r2, h2)
	}
}
