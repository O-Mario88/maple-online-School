package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

func TestParentPortalFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"parent": {
			"me": { "name": "Mary N.", "mode": "Parent Mode", "avatar": { "$asset": "assets/images/mock/pp-mary.png" } },
			"children": [
				{ "id": "daniel", "name": "Daniel", "level": "O-Level", "school": "Maple Online School", "avatar": { "$asset": "assets/images/mock/pp-daniel.png" } },
				{ "id": "grace", "name": "Grace", "level": "Primary 6", "school": "Green Valley School", "avatar": { "$asset": "assets/images/mock/pp-grace.png" } }
			],
			"term": "Term 2, 2026",
			"settings": {
				"qrPhone": { "$asset": "assets/images/mock/pp-qr-phone.png" },
				"guardians": [
					{ "name": "Mary N. (You)", "role": "Parent (Primary)", "access": "Full Access", "you": true, "avatar": { "$asset": "assets/images/mock/pp-mary.png" } },
					{ "name": "John O.", "role": "Guardian (Father)", "access": "View Only", "you": false, "avatar": { "$asset": "assets/images/mock/pp-john.png" } }
				],
				"digest": {
					"phone": "+256 772 345 678",
					"note": "Weekly digest will be sent every Sunday at 7:00 PM.",
					"whatsapp": { "$asset": "assets/images/mock/consent-whatsapp.png" },
					"flag": { "$asset": "assets/images/mock/consent-flag-ug.png" }
				}
			}
		}
	}`)

	got, err := parentPortalFromExport(raw)
	if err != nil {
		t.Fatalf("parentPortalFromExport: %v", err)
	}
	if len(got.Children) != 2 {
		t.Fatalf("want 2 children, got %d", len(got.Children))
	}
	if parentAssetKey(got.Me.Avatar) != "parent/pp-mary.png" {
		t.Errorf("avatar key: want parent/pp-mary.png, got %q", parentAssetKey(got.Me.Avatar))
	}
	assets := collectParentAssets(got)
	if len(assets) < 6 {
		t.Errorf("want at least 6 distinct assets, got %d (%v)", len(assets), assets)
	}
}

func TestSeedParentPortalIdempotent(t *testing.T) {
	dbURL := os.Getenv("SEED_PARENT_PORTAL_DB")
	if dbURL == "" {
		t.Skip("SEED_PARENT_PORTAL_DB not set")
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
	n1, err := seedParentPortal(ctx, pool, exported, appRoot, "parent@maple.school")
	if err != nil {
		t.Fatalf("seed 1: %v", err)
	}
	n2, err := seedParentPortal(ctx, pool, exported, appRoot, "parent@maple.school")
	if err != nil {
		t.Fatalf("seed 2 (idempotent): %v", err)
	}
	if n1 != 3 || n2 != 3 {
		t.Errorf("want 3 children seeded both runs, got %d and %d", n1, n2)
	}
}
