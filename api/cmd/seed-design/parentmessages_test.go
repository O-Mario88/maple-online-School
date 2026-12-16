package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/postgres"
)

func TestParentMessagesFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"parent": {
			"messages": {
				"threads": [
					{ "id": "sarah", "kind": "teacher", "name": "Ms. Sarah N.", "avatar": { "$asset": "assets/images/mock/pp-sarah.png" }, "subject": "Mathematics", "child": "Daniel (O-Level)", "preview": "Great progress...", "previewLong": "Great progress this week!", "time": "10:24 AM", "unread": 2, "online": true }
				],
				"chat": [
					{ "from": "teacher", "text": "Hello Mrs. Mary", "time": "10:12 AM" }
				],
				"meetings": [
					{ "teacher": "Ms. Sarah N.", "subject": "Mathematics", "child": "Daniel (O-Level)", "when": "Tue, 28 Oct 2026 • 3:00 PM", "status": "Confirmed", "avatar": { "$asset": "assets/images/mock/pp-sarah.png" } }
				],
				"announcements": [
					{ "title": "Term 2 Assessments Begin", "body": "Next week.", "date": "23 Oct 2026", "icon": "clock", "tone": "orange" }
				],
				"helpArt": { "$asset": "assets/images/mock/pp-help-art.png" }
			}
		}
	}`)
	got, err := parentMessagesFromExport(raw)
	if err != nil {
		t.Fatalf("parentMessagesFromExport: %v", err)
	}
	if len(got.Threads) != 1 || len(got.Chat) != 1 || len(got.Meetings) != 1 {
		t.Fatalf("unexpected seed counts: %+v", got)
	}
}

func TestSeedParentMessagesIdempotent(t *testing.T) {
	dbURL := os.Getenv("SEED_PARENT_MESSAGES_DB")
	if dbURL == "" {
		t.Skip("SEED_PARENT_MESSAGES_DB not set")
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
	t1, m1, err := seedParentMessages(ctx, pool, exported, appRoot, "parent@maple.school")
	if err != nil {
		t.Fatalf("seed 1: %v", err)
	}
	t2, m2, err := seedParentMessages(ctx, pool, exported, appRoot, "parent@maple.school")
	if err != nil {
		t.Fatalf("seed 2: %v", err)
	}
	if t1 != 6 || t2 != 6 || m1 != 1 || m2 != 1 {
		t.Errorf("want 6 threads and 1 meeting both runs, got (%d,%d) and (%d,%d)", t1, m1, t2, m2)
	}
}
