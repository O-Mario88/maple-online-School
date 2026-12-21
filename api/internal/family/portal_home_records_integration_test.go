package family

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"
)

// A parent who signed up for real has no stored design profile: their home is built from the child's own records,
// and the unread counts are the parent's own (audit findings F-009 and F-021).
func TestAParentsHomeIsBuiltFromTheirLinkedChildsRecords(t *testing.T) {
	f := newFamilies(t)
	ctx := context.Background()
	parent := f.w.Person("parent", "", 0)
	f.w.LinkParent(parent, f.student, "approved")
	class := f.w.Class(f.school, f.teacher)
	f.w.Enrol(class, f.student)
	var due int64
	if err := f.w.Pool.QueryRow(ctx, `INSERT INTO assessments_assessment (type, source, max_score, created_at, created_by_id, instructions,
		  is_published, title, due_at) VALUES ('assignment', 'manual_school_test', 20, now(), $1, 'Do it.', true, 'Fractions practice', now() + interval '2 days')
		RETURNING id`, f.teacher).Scan(&due); err != nil {
		t.Fatalf("work: %v", err)
	}
	if _, err := f.w.Pool.Exec(ctx, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, due, class); err != nil {
		t.Fatalf("set work: %v", err)
	}

	code, home := f.w.Call(parent, http.MethodGet, homeURL, nil)
	if code != http.StatusOK {
		t.Fatalf("home: %d %v", code, home)
	}
	kids := home["children_profiles"].([]any)
	if len(kids) != 1 {
		t.Fatalf("the linked child is on the home: %v", kids)
	}
	child := kids[0].(map[string]any)
	var name, school string
	_ = f.w.Pool.QueryRow(ctx, `SELECT full_name FROM accounts_user WHERE id = $1`, f.student).Scan(&name)
	_ = f.w.Pool.QueryRow(ctx, `SELECT name FROM institutions_institution WHERE id = $1`, f.school).Scan(&school)
	if child["fullName"] != name || child["school"] != school {
		t.Errorf("the child's own name and school: %v", child)
	}
	upcoming := child["upcomingActivities"].([]any)
	if len(upcoming) != 1 || upcoming[0].(map[string]any)["title"] != "Fractions practice" {
		t.Errorf("work due soon is upcoming: %v", upcoming)
	}
	if href := upcoming[0].(map[string]any)["href"]; href != "/family/academics?tab=assignments" {
		t.Errorf("work due opens the child's Assignments in the parent portal: %v", href)
	}
	if home["unread_notifications"] != float64(0) {
		t.Errorf("a parent with no notifications sees none: %v", home["unread_notifications"])
	}
	if wk, _ := home["week_range"].(string); wk == "20 – 26 Oct 2026" || !strings.Contains(wk, time.Now().Format("2006")) {
		t.Errorf("the week is this week: %q", wk)
	}

	if _, err := f.w.Pool.Exec(ctx, `INSERT INTO inbox_notifications (user_id, kind, title) VALUES ($1, 'test', 'One'), ($1, 'test', 'Two')`, parent); err != nil {
		t.Fatalf("notes: %v", err)
	}
	if _, home = f.w.Call(parent, http.MethodGet, homeURL, nil); home["unread_notifications"] != float64(2) {
		t.Errorf("the parent's own unread notifications: %v", home["unread_notifications"])
	}
	code, frame := f.w.Call(parent, http.MethodGet, "/api/v1/family/frame/", nil)
	if code != http.StatusOK {
		t.Fatalf("frame: %d %v", code, frame)
	}
	if me := frame["me"].(map[string]any); me["notifications"] != float64(2) {
		t.Errorf("the frame's bell counts the parent's own unread notifications: %v", me)
	}
}
