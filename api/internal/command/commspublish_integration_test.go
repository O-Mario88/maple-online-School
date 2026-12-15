package command_test

import (
	"context"
	"net/http"
	"testing"
)

const (
	announcementsPath = "/api/v1/command/comms/announcements/"
	broadcastsPath    = "/api/v1/command/comms/broadcasts/"
)

func TestAnnouncementsAndBroadcastsLifecycle(t *testing.T) {
	w := commandWorld(t)
	school := w.School("Comms Publish Test School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)

	var createdAnnIDs []string
	var createdBcIDs []string
	t.Cleanup(func() {
		ctx := context.Background()
		for _, id := range createdAnnIDs {
			_, _ = w.Pool.Exec(ctx, `DELETE FROM command_announcements WHERE ref_id = $1`, id)
		}
		for _, id := range createdBcIDs {
			_, _ = w.Pool.Exec(ctx, `DELETE FROM command_broadcasts WHERE ref_id = $1`, id)
		}
	})

	// 1. Auth checks
	if code, _ := w.Call(0, http.MethodGet, announcementsPath, nil); code != http.StatusUnauthorized {
		t.Fatalf("unauth announcements GET: want 401, got %d", code)
	}
	if code, _ := w.Call(teacher, http.MethodGet, broadcastsPath, nil); code != http.StatusForbidden {
		t.Fatalf("teacher broadcasts GET: want 403, got %d", code)
	}

	// 2. Announcement CRUD lifecycle: create -> edit -> schedule -> publish -> duplicate -> archive
	code, created := w.Call(admin, http.MethodPost, announcementsPath, map[string]any{
		"title": "Test Term 3 Exam Notice",
	})
	if code != http.StatusCreated {
		t.Fatalf("create announcement: want 201, got %d (%v)", code, created)
	}
	ann := created["announcement"].(map[string]any)
	annID := ann["id"].(string)
	createdAnnIDs = append(createdAnnIDs, annID)
	if ann["status"] != "Draft" {
		t.Fatalf("expected Draft status, got %v", ann["status"])
	}

	code, edited := w.Call(admin, http.MethodPatch, announcementsPath+annID+"/", map[string]any{
		"title": "Test Term 3 Final Timetable",
	})
	if code != http.StatusOK || edited["announcement"].(map[string]any)["title"] != "Test Term 3 Final Timetable" {
		t.Fatalf("edit announcement failed: %d %v", code, edited)
	}

	code, sched := w.Call(admin, http.MethodPost, announcementsPath+annID+"/schedule/", map[string]any{
		"date_label": "Oct 30, 2026\n09:00 AM",
	})
	if code != http.StatusOK || sched["announcement"].(map[string]any)["status"] != "Scheduled" {
		t.Fatalf("schedule announcement failed: %d %v", code, sched)
	}

	code, pub := w.Call(admin, http.MethodPost, announcementsPath+annID+"/publish/", nil)
	if code != http.StatusOK || pub["announcement"].(map[string]any)["status"] != "Published" {
		t.Fatalf("publish announcement failed: %d %v", code, pub)
	}

	code, dup := w.Call(admin, http.MethodPost, announcementsPath+annID+"/duplicate/", nil)
	if code != http.StatusCreated {
		t.Fatalf("duplicate announcement failed: %d %v", code, dup)
	}
	dupID := dup["announcement"].(map[string]any)["id"].(string)
	createdAnnIDs = append(createdAnnIDs, dupID)

	code, arch := w.Call(admin, http.MethodPost, announcementsPath+annID+"/archive/", nil)
	if code != http.StatusOK || arch["announcement"].(map[string]any)["status"] != "Archived" {
		t.Fatalf("archive announcement failed: %d %v", code, arch)
	}

	// 3. Broadcast validation & creation
	if code, _ := w.Call(admin, http.MethodPost, broadcastsPath, map[string]any{
		"title":    "",
		"content":  "Body",
		"channels": []string{"Email"},
	}); code != http.StatusBadRequest {
		t.Fatalf("empty broadcast title: want 400, got %d", code)
	}

	code, bcCreated := w.Call(admin, http.MethodPost, broadcastsPath, map[string]any{
		"title":    "Test Broadcast Alert",
		"content":  "Please verify your Term 3 timetable before Monday morning.",
		"audience": "Students",
		"channels": []string{"Email", "SMS"},
		"when":     "now",
		"reach":    12400,
	})
	if code != http.StatusCreated {
		t.Fatalf("create broadcast: want 201, got %d (%v)", code, bcCreated)
	}
	bc := bcCreated["broadcast"].(map[string]any)
	bcID := bc["id"].(string)
	createdBcIDs = append(createdBcIDs, bcID)
	if bc["status"] != "Sending" {
		t.Fatalf("expected Sending status, got %v", bc["status"])
	}
}
