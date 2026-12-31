package command_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// noticesFor counts the inbox notices a person holds with this kind and title.
func noticesFor(t *testing.T, w *testkit.World, user int64, kind, title string) int64 {
	t.Helper()
	var n int64
	if err := w.Pool.QueryRow(context.Background(),
		`SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND kind = $2 AND title = $3`, user, kind, title).Scan(&n); err != nil {
		t.Fatalf("count notices: %v", err)
	}
	return n
}

// deliveredCount counts every notice of this kind and title.
func deliveredCount(t *testing.T, w *testkit.World, kind, title string) int64 {
	t.Helper()
	var n int64
	if err := w.Pool.QueryRow(context.Background(),
		`SELECT count(*) FROM inbox_notifications WHERE kind = $1 AND title = $2`, kind, title).Scan(&n); err != nil {
		t.Fatalf("count delivered: %v", err)
	}
	return n
}

func reachOf(row map[string]any) (int64, bool) {
	v, ok := row["reach"].(float64)
	return int64(v), ok
}

func TestPublishingAnAnnouncementDeliversItToItsAudience(t *testing.T) {
	w := commandWorld(t)
	school := w.School("Announcement Delivery School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)
	learner := w.Person("student", "student", school)
	parent := w.Person("parent", "", 0)
	// A parent who switched announcements off in Settings is left out, and the reach doesn't count them.
	quiet := w.Person("parent", "", 0)
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO parent_portal_preferences (user_id, alert_announcements) VALUES ($1, false)`, quiet); err != nil {
		t.Fatal(err)
	}
	const title = "Delivery test: platform maintenance on Saturday"
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM inbox_notifications WHERE title = $1`, title)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM command_announcements WHERE title = $1`, title)
	})

	code, created := w.Call(admin, http.MethodPost, announcementsPath, map[string]any{"title": title})
	if code != http.StatusCreated {
		t.Fatalf("create: want 201, got %d (%v)", code, created)
	}
	id := created["announcement"].(map[string]any)["id"].(string)

	code, pub := w.Call(admin, http.MethodPost, announcementsPath+id+"/publish/", nil)
	if code != http.StatusOK {
		t.Fatalf("publish: want 200, got %d (%v)", code, pub)
	}
	for name, who := range map[string]int64{"teacher": teacher, "learner": learner, "parent": parent} {
		if n := noticesFor(t, w, who, "announcement", title); n != 1 {
			t.Fatalf("%s: want 1 announcement notice, got %d", name, n)
		}
	}
	if n := noticesFor(t, w, quiet, "announcement", title); n != 0 {
		t.Fatalf("a parent with announcements off: want 0 notices, got %d", n)
	}
	if n := noticesFor(t, w, admin, "announcement", title); n != 0 {
		t.Fatalf("a Maple admin is not one of All Users: want 0 notices, got %d", n)
	}
	delivered := deliveredCount(t, w, "announcement", title)
	if reach, ok := reachOf(pub["announcement"].(map[string]any)); !ok || reach < delivered {
		t.Fatalf("reach must be at least the notices still there (%d), got %v", delivered, pub["announcement"].(map[string]any)["reach"])
	}

	// Publishing again must not deliver a second time.
	if code, _ := w.Call(admin, http.MethodPost, announcementsPath+id+"/publish/", nil); code != http.StatusConflict {
		t.Fatalf("second publish: want 409, got %d", code)
	}
	if n := noticesFor(t, w, teacher, "announcement", title); n != 1 {
		t.Fatalf("after a second publish the teacher must still hold 1 notice, got %d", n)
	}
}

func TestSendingABroadcastNowDeliversItOnlyToItsAudience(t *testing.T) {
	w := commandWorld(t)
	school := w.School("Broadcast Delivery School")
	admin := w.Person("admin", "admin", school)
	teacher := w.Person("teacher", "teacher", school)
	learner := w.Person("student", "student", school)
	const title = "Delivery test: staff meeting moved"
	const sentReach = 999999
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM inbox_notifications WHERE title = $1`, title)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM command_broadcasts WHERE title = $1`, title)
	})

	code, out := w.Call(admin, http.MethodPost, broadcastsPath, map[string]any{
		"title": title, "content": "The meeting is now at 4 PM.", "audience": "Teachers",
		"channels": []string{"Email", "Push"}, "when": "now", "reach": sentReach,
	})
	if code != http.StatusCreated {
		t.Fatalf("send: want 201, got %d (%v)", code, out)
	}
	if n := noticesFor(t, w, teacher, "broadcast", title); n != 1 {
		t.Fatalf("teacher: want 1 broadcast notice, got %d", n)
	}
	if n := noticesFor(t, w, learner, "broadcast", title); n != 0 {
		t.Fatalf("a learner is not a teacher: want 0 notices, got %d", n)
	}
	delivered := deliveredCount(t, w, "broadcast", title)
	// Another package's test may remove a teacher it made, and their notice, between the sending and this count.
	if reach, ok := reachOf(out["broadcast"].(map[string]any)); !ok || reach < delivered || reach == sentReach {
		t.Fatalf("reach must be the people reached (at least %d), not the figure the page sent; got %v", delivered, out["broadcast"].(map[string]any)["reach"])
	}
}
