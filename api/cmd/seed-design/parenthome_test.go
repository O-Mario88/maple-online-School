package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

func TestParentHomeFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"parentHome": {
			"weekRange": "20 – 26 Oct 2026",
			"unreadNotifications": 4,
			"sidebarBooksArt": { "$asset": "assets/images/mock/pdash-sidebar-promo.jpg" },
			"heroBooksArt": { "$asset": "assets/images/mock/pdash-hero-books.jpg" },
			"childrenProfiles": [
				{
					"id": "mary",
					"tabName": "Mary N.",
					"tabGrade": "Primary 6",
					"firstName": "Mary",
					"fullName": "Mary N.",
					"grade": "Primary 6",
					"school": "Maple Online School",
					"gradeAndSchool": "Primary 6 • Maple Online School",
					"claimSource": "Platform Login Claim",
					"claimToken": "MPL-8821",
					"admissionNo": "MOS-2026-0184",
					"avatar": { "$asset": "assets/images/mock/pdash-mary-avatar.jpg" },
					"heroPhoto": { "$asset": "assets/images/mock/pdash-hero-mary.jpg" },
					"statusBadge": "Active Learner",
					"overallCompletion": 89
				}
			],
			"claimableChild": {
				"id": "amina",
				"fullName": "Amina K.",
				"school": "Kisubi High School"
			}
		}
	}`)
	got, err := parentHomeFromExport(raw)
	if err != nil {
		t.Fatalf("parentHomeFromExport: %v", err)
	}
	if len(got.ChildrenProfiles) != 1 || got.ClaimableChild.ID != "amina" {
		t.Fatalf("unexpected seed: %+v", got)
	}
}

func TestSeedParentHomeIdempotent(t *testing.T) {
	dbURL := os.Getenv("SEED_PARENT_HOME_DB")
	if dbURL == "" {
		t.Skip("SEED_PARENT_HOME_DB not set")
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
	n1, err := seedParentHome(ctx, pool, exported, appRoot, "parent@maple.school")
	if err != nil {
		t.Fatalf("seed 1: %v", err)
	}
	n2, err := seedParentHome(ctx, pool, exported, appRoot, "parent@maple.school")
	if err != nil {
		t.Fatalf("seed 2: %v", err)
	}
	if n1 != 4 || n2 != 4 {
		t.Errorf("want 4 linked children both runs, got %d and %d", n1, n2)
	}
}
