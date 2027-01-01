package learnerplan

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const templateBody = `{
  "hero": "plan/hero.png",
  "goals": ["UNEB UCE (Lower Secondary)", "UNEB UACE (S5–S6)"],
  "targets": ["Mar 2027", "Oct 2027"],
  "lengths": [12, 24],
  "weeks": 24,
  "styles": ["Visual + Practice", "Practice first"],
  "phases": [{"title": "Foundations", "from": 1, "to": 12, "about": "Core topics."}, {"title": "Readiness", "from": 13, "to": 24, "about": "Close gaps."}],
  "goal_note": "Master every syllabus outcome.",
  "schedule": [{"day": "Mon", "items": ["Mathematics · 40 min"]}],
  "tips": [{"id": "t1", "title": "Watch one Physics lesson daily", "sub": "Forces.", "subject": "Physics", "action": "lesson", "href": "/learn/lesson?id=vl-p1"}],
  "recommended": ["vl-p1"],
  "picks": {"vl-p1": "Lessons"},
  "addable": ["ICT", "Geography"]
}`

func world(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	clear := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM site_content WHERE key = 'learner-plan'`)
	}
	clear()
	t.Cleanup(clear)
	return w
}

func writeTemplate(t *testing.T, w *testkit.World) {
	t.Helper()
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO site_content (key, body) VALUES ('learner-plan', $1)`, templateBody); err != nil {
		t.Fatal(err)
	}
}

func mine() map[string]any {
	return map[string]any{
		"goal": "UNEB UACE (S5–S6)", "target": "Oct 2027", "weeks": 24, "style": "Practice first",
		"focus":      []any{map[string]any{"id": "f1", "text": "S3 Maths · Quadratic Equations", "done": true, "href": "/learn/lessons?subject=Mathematics"}},
		"milestones": []any{map[string]any{"id": "g1", "title": "Finish Foundations", "week": 6, "done": true, "progress": 1}},
		"sessions":   []any{map[string]any{"day": "Mon", "start": "15:00", "end": "15:45", "subject": "Mathematics", "topic": "Quadratics", "kind": "study"}},
		"subjects":   []string{"ICT"},
	}
}

func TestALearnerKeepsTheirOwnPlan(t *testing.T) {
	w := world(t)
	learner := w.Person("student", "", 0)
	other := w.Person("student", "", 0)

	if code, _ := w.Call(learner, http.MethodGet, "/api/v1/learner/plan/", nil); code != http.StatusNotFound {
		t.Fatalf("no plan written yet: %d", code)
	}
	writeTemplate(t, w)
	if code, _ := w.Call(w.Person("teacher", "", 0), http.MethodGet, "/api/v1/learner/plan/", nil); code != http.StatusForbidden {
		t.Errorf("the plan is for learners: %d", code)
	}

	code, got := w.Call(learner, http.MethodGet, "/api/v1/learner/plan/", nil)
	if code != http.StatusOK {
		t.Fatalf("the plan: %d %v", code, got)
	}
	plan := got["plan"].(map[string]any)
	if !strings.HasSuffix(plan["hero"].(string), "plan/hero.png") || len(plan["phases"].([]any)) != 2 {
		t.Errorf("what Maple wrote, its picture served: %v", plan)
	}
	m := got["mine"].(map[string]any)
	if m["goal"] != "UNEB UCE (Lower Secondary)" || m["weeks"] != float64(24) || len(m["focus"].([]any)) != 0 || got["week"] != float64(1) {
		t.Errorf("a plan nobody has set starts on the first choices, in week 1: %v week %v", m, got["week"])
	}

	if code, b := w.Call(learner, http.MethodPut, "/api/v1/learner/plan/mine/", mine()); code != http.StatusOK {
		t.Fatalf("the learner sets their plan: %d %v", code, b)
	}
	// Seven weeks in: the plan started six weeks ago.
	if _, err := w.Pool.Exec(context.Background(), `UPDATE learner_plans SET started_on = $2 WHERE account_id = $1`, learner, time.Now().AddDate(0, 0, -42)); err != nil {
		t.Fatal(err)
	}
	_, got = w.Call(learner, http.MethodGet, "/api/v1/learner/plan/", nil)
	m = got["mine"].(map[string]any)
	if m["goal"] != "UNEB UACE (S5–S6)" || m["style"] != "Practice first" || m["subjects"].([]any)[0] != "ICT" || got["week"] != float64(7) {
		t.Errorf("read back, seven weeks in: %v week %v", m, got["week"])
	}
	if f := m["focus"].([]any)[0].(map[string]any); f["done"] != true || f["href"] != "/learn/lessons?subject=Mathematics" {
		t.Errorf("the week's focus: %v", f)
	}
	// Saving again keeps the day the plan started.
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/plan/mine/", mine()); code != http.StatusOK {
		t.Fatal("saving again")
	}
	if _, got = w.Call(learner, http.MethodGet, "/api/v1/learner/plan/", nil); got["week"] != float64(7) {
		t.Errorf("still week 7: %v", got["week"])
	}
	// Progress brought forward from before Maple kept records, with the next topic, rides with the subject.
	if _, err := w.Pool.Exec(context.Background(), `UPDATE learner_plans SET subjects_before = '[{"name": "ICT", "progress": 0.4, "next": "Topic 2 · Spreadsheets"}]' WHERE account_id = $1`, learner); err != nil {
		t.Fatal(err)
	}
	_, got = w.Call(learner, http.MethodGet, "/api/v1/learner/plan/", nil)
	if rows := got["subjects"].([]any); len(rows) != 1 || rows[0].(map[string]any)["progress_before"] != 0.4 || rows[0].(map[string]any)["next"] != "Topic 2 · Spreadsheets" {
		t.Errorf("the plan's subjects: %v", got["subjects"])
	}
	// Saving the plan leaves what was brought forward alone.
	if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/plan/mine/", mine()); code != http.StatusOK {
		t.Fatal("saving once more")
	}
	if _, got = w.Call(learner, http.MethodGet, "/api/v1/learner/plan/", nil); got["subjects"].([]any)[0].(map[string]any)["progress_before"] != 0.4 {
		t.Errorf("still brought forward: %v", got["subjects"])
	}
	if _, theirs := w.Call(other, http.MethodGet, "/api/v1/learner/plan/", nil); len(theirs["mine"].(map[string]any)["focus"].([]any)) != 0 {
		t.Errorf("each learner's plan is their own: %v", theirs["mine"])
	}
}

func TestAPlanKeepsToWhatMapleOffers(t *testing.T) {
	w := world(t)
	writeTemplate(t, w)
	learner := w.Person("student", "", 0)
	bad := map[string]func(map[string]any){
		"goal":    func(m map[string]any) { m["goal"] = "Be an astronaut" },
		"target":  func(m map[string]any) { m["target"] = "Jan 2030" },
		"length":  func(m map[string]any) { m["weeks"] = 13 },
		"style":   func(m map[string]any) { m["style"] = "Sleep learning" },
		"subject": func(m map[string]any) { m["subjects"] = []string{"Astronomy"} },
		"focus text": func(m map[string]any) {
			m["focus"] = []any{map[string]any{"id": "f1", "text": " ", "done": false, "href": "/learn"}}
		},
		"focus link": func(m map[string]any) {
			m["focus"] = []any{map[string]any{"id": "f1", "text": "Go", "done": false, "href": "https://elsewhere.example"}}
		},
		"milestone week": func(m map[string]any) {
			m["milestones"] = []any{map[string]any{"id": "g1", "title": "Late", "week": 30, "done": false, "progress": 0}}
		},
		"session time": func(m map[string]any) {
			m["sessions"] = []any{map[string]any{"day": "Mon", "start": "16:00", "end": "15:00", "subject": "", "topic": "x", "kind": "study"}}
		},
		"session day": func(m map[string]any) {
			m["sessions"] = []any{map[string]any{"day": "Someday", "start": "15:00", "end": "16:00", "subject": "", "topic": "x", "kind": "study"}}
		},
	}
	for name, spoil := range bad {
		m := mine()
		spoil(m)
		if code, _ := w.Call(learner, http.MethodPut, "/api/v1/learner/plan/mine/", m); code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d", name, code)
		}
	}
}

// A learner in a school's classes never set subjects up themselves: theirs are the ones their classes teach, and the
// plan they start with aims at the exam of their own class.
func TestASchoolLearnersPlanStartsFromTheirClasses(t *testing.T) {
	w := world(t)
	writeTemplate(t, w)
	ctx := context.Background()
	school := w.School("Plan School")
	teacher, learner := w.Person("teacher", "subject_teacher", school), w.Person("student", "student", school)
	home, maths := w.Class(school, teacher), w.Class(school, teacher)
	var name string
	if err := w.Pool.QueryRow(ctx, `WITH offered AS (
		  INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) SELECT true, $1, min(id) FROM curriculum_subject RETURNING id, subject_id),
		lesson AS (UPDATE classes_class SET institution_subject_id = (SELECT id FROM offered) WHERE id = $2)
		SELECT s.name FROM offered o JOIN curriculum_subject s ON s.id = o.subject_id`, school, maths).Scan(&name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, maths)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE institution_id = $1`, school)
	})
	if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET class_level_id = $1 WHERE id = ANY($2)`, w.ClassLevelNamed("S1"), []int64{home, maths}); err != nil {
		t.Fatal(err)
	}
	w.Enrol(home, learner)
	w.Enrol(maths, learner)

	_, got := w.Call(learner, http.MethodGet, "/api/v1/learner/plan/", nil)
	if rows := got["subjects"].([]any); len(rows) != 1 || rows[0].(map[string]any)["name"] != name {
		t.Errorf("subjects = %v, want %s from their class", got["subjects"], name)
	}
	target := got["mine"].(map[string]any)["target"].(string)
	if got["mine"].(map[string]any)["goal"] != "UNEB UCE (Lower Secondary)" || !strings.HasPrefix(target, "Nov ") {
		t.Errorf("a Senior One learner aims at %v by %v", got["mine"].(map[string]any)["goal"], target)
	}
	own := mine()
	own["goal"], own["target"] = "UNEB UCE (Lower Secondary)", target
	if code, b := w.Call(learner, http.MethodPut, "/api/v1/learner/plan/mine/", own); code != http.StatusOK {
		t.Errorf("their own exam's date can be saved: %d %v", code, b)
	}
}

// What Maple offers moves on, with the new year above all. A plan made before keeps what its learner chose, and can
// still be changed: ticking one task saves the whole plan.
func TestAPlanMadeBeforeTheOfferMovedOnCanStillBeChanged(t *testing.T) {
	w := world(t)
	writeTemplate(t, w)
	learner := w.Person("student", "", 0)
	before := mine()
	before["goal"], before["target"], before["weeks"], before["style"], before["subjects"] = "UNEB PLE (Primary 7)", "Nov 2026", 36, "Listening", []string{"Latin"}
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO learner_plans (account_id, state) VALUES ($1, $2)`, learner, before); err != nil {
		t.Fatal(err)
	}
	_, got := w.Call(learner, http.MethodGet, "/api/v1/learner/plan/", nil)
	if targets := got["plan"].(map[string]any)["targets"].([]any); len(targets) != 3 || targets[0] != "Nov 2026" {
		t.Errorf("their own date is among the choices, in order: %v", targets)
	}
	before["focus"].([]any)[0].(map[string]any)["done"] = false
	if code, b := w.Call(learner, http.MethodPut, "/api/v1/learner/plan/mine/", before); code != http.StatusOK {
		t.Fatalf("ticking a task on a plan made last year: %d %v", code, b)
	}
	// It is theirs alone: nobody else may choose it.
	if code, _ := w.Call(w.Person("student", "", 0), http.MethodPut, "/api/v1/learner/plan/mine/", before); code != http.StatusBadRequest {
		t.Errorf("another learner chose what is not offered: %d", code)
	}
}
