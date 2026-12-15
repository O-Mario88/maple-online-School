package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

func TestSchoolSettingsFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"settings": {
			"users": [
				{ "n": 1, "name": "Mary Namaganda", "email": "mary@mapleschool.ac.ug", "role": "Principal", "status": "Active", "last": "Today, 10:24 AM", "avatar": { "$asset": "assets/images/mock/pp-mary.png" } }
			],
			"roles": ["Bursar", "Principal"],
			"permissionAreas": ["Finance", "Academic"],
			"permissions": {
				"Finance": [["Manage fee structures", true], ["Refund payments", false]]
			},
			"plan": {
				"name": "Maple Growth",
				"until": "Renews Dec 10, 2026",
				"price": "UGX 3,500,000 / term",
				"students": 486,
				"limit": 700,
				"features": ["Up to 700 learners"],
				"next": "Dec 10, 2026",
				"amount": "UGX 3,500,000",
				"method": "MTN Mobile Money (****3456)"
			},
			"log": [
				{ "n": 1, "when": "Oct 18, 10:24 AM", "user": "Mary N.", "action": "Updated student record", "detail": "Daniel Okello (P4A)", "ip": "41.220.15.8" }
			]
		}
	}`)
	got, err := schoolSettingsFromExport(raw)
	if err != nil {
		t.Fatalf("schoolSettingsFromExport: %v", err)
	}
	if len(got.Users) != 1 || len(got.Log) != 1 || got.Plan.Limit != 700 {
		t.Fatalf("unexpected seed: %+v", got)
	}
}

func TestSeedSchoolSettingsIdempotent(t *testing.T) {
	dbURL := os.Getenv("SEED_SCHOOL_SETTINGS_DB")
	if dbURL == "" {
		t.Skip("SEED_SCHOOL_SETTINGS_DB not set")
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
	u1, l1, err := seedSchoolSettings(ctx, pool, exported, appRoot)
	if err != nil {
		t.Fatalf("seed 1: %v", err)
	}
	u2, l2, err := seedSchoolSettings(ctx, pool, exported, appRoot)
	if err != nil {
		t.Fatalf("seed 2: %v", err)
	}
	if u1 != 10 || u2 != 10 || l1 != 8 || l2 != 8 {
		t.Errorf("want 10 users and 8 log rows both runs, got (%d,%d) and (%d,%d)", u1, l1, u2, l2)
	}
}
