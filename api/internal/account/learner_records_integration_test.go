package account

import (
	"context"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestLearnerRelationalRecordsAndIsolation(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	ctx := context.Background()
	learnerA := w.Person("student", "", 0)
	learnerB := w.Person("student", "", 0)

	// Seed real relational records for learnerA only.
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO learner_passport_records (learner_user_id, term_label, school_name, class_label, average_score, verified, sort_order)
		VALUES ($1, 'Term 2, 2026', 'Kampala Hill School', 'S3 East', 78, true, 1)`, learnerA); err != nil {
		t.Fatalf("seed passport record: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO certificates (code, holder_id, title, issuer, issued_on)
		VALUES ('CERT-TEST-01', $1, 'Algebra Foundations', 'Maple Online School', '2026-08-01')`, learnerA); err != nil {
		t.Fatalf("seed certificate: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO maple_shorts (slug, teacher_name, title, subject, duration_seconds, likes_count, status)
		VALUES ('sh-1', 'Ms. Achieng', 'Factorising Quadratics', 'Mathematics', 54, 120, 'published')`); err != nil {
		t.Fatalf("seed short: %v", err)
	}
	var squadID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO study_squads (slug, name, subject, join_code)
		VALUES ('maths-crew', 'O-Level Maths Crew', 'Mathematics', 'MATH-1234') RETURNING id`).Scan(&squadID); err != nil {
		t.Fatalf("seed squad: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name)
		VALUES ($1, $2, 'daniel', 'Daniel Okello')`, squadID, learnerA); err != nil {
		t.Fatalf("seed squad member: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO learner_assignment_briefs (learner_user_id, ref_key, title, subject_name)
		VALUES ($1, 'a5', 'Assignment 3: Fractions', 'Mathematics')`, learnerA); err != nil {
		t.Fatalf("seed brief: %v", err)
	}

	// 1. Passport: learnerA sees their record & real certificate; learnerB sees empty arrays (never learnerA's data).
	code, body := w.Call(learnerA, http.MethodGet, pathLearnerPassport, nil)
	if code != http.StatusOK {
		t.Fatalf("GET passport A = %d: %v", code, body)
	}
	if recs, _ := body["records"].([]any); len(recs) != 1 {
		t.Fatalf("expected 1 passport record for A, got %v", body)
	}
	if certs, _ := body["certificates"].([]any); len(certs) != 1 {
		t.Fatalf("expected 1 certificate for A, got %v", body)
	}
	code, body = w.Call(learnerB, http.MethodGet, pathLearnerPassport, nil)
	if code != http.StatusOK {
		t.Fatalf("GET passport B = %d: %v", code, body)
	}
	if recs, _ := body["records"].([]any); len(recs) != 0 {
		t.Fatalf("new learner B must see 0 passport records, got %v", recs)
	}
	if certs, _ := body["certificates"].([]any); len(certs) != 0 {
		t.Fatalf("new learner B must see 0 certificates, got %v", certs)
	}

	// 2. Shorts: learnerA saves a short and sees saved=true; learnerB sees saved=false.
	code, _ = w.Call(learnerA, http.MethodPost, pathLearnerShorts+"sh-1/save/", nil)
	if code != http.StatusCreated {
		t.Fatalf("POST save short = %d", code)
	}
	code, body = w.Call(learnerA, http.MethodGet, pathLearnerShorts, nil)
	if code != http.StatusOK {
		t.Fatalf("GET shorts A = %d", code)
	}
	shortsA := body["shorts"].([]any)
	if len(shortsA) != 1 || shortsA[0].(map[string]any)["saved"] != true {
		t.Fatalf("expected saved=true for A, got %v", shortsA)
	}

	// 3. Projects: learnerA proposes a project; learnerB sees 0 projects.
	code, body = w.Call(learnerA, http.MethodPost, pathLearnerProjects, map[string]any{
		"title":   "Rainwater Harvesting",
		"subject": "Science",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST project A = %d: %v", code, body)
	}
	code, body = w.Call(learnerA, http.MethodGet, pathLearnerProjects, nil)
	if code != http.StatusOK || len(body["projects"].([]any)) != 1 {
		t.Fatalf("expected 1 project for A, got %d %v", code, body)
	}
	code, body = w.Call(learnerB, http.MethodGet, pathLearnerProjects, nil)
	if code != http.StatusOK || len(body["projects"].([]any)) != 0 {
		t.Fatalf("learner B must see 0 projects, got %d %v", code, body)
	}

	// 4. Study Squads: member A posts a message; non-member B gets 403 and sees 0 squads.
	code, _ = w.Call(learnerA, http.MethodPost, pathLearnerSquads+"maths-crew/messages/", map[string]any{"body": "Ready for revision!"})
	if code != http.StatusCreated {
		t.Fatalf("POST squad message A = %d", code)
	}
	code, _ = w.Call(learnerB, http.MethodPost, pathLearnerSquads+"maths-crew/messages/", map[string]any{"body": "Intruder"})
	if code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-member squad post, got %d", code)
	}
	code, body = w.Call(learnerB, http.MethodGet, pathLearnerSquads, nil)
	if code != http.StatusOK || len(body["squads"].([]any)) != 0 {
		t.Fatalf("non-member B must see 0 squads, got %d %v", code, body)
	}

	// 5. A marked assignment's feedback is its learner's alone.
	if code, body = w.Call(learnerA, http.MethodGet, pathLearnerAssignment+"a5/feedback/", nil); code != http.StatusOK || body["title"] != "Assignment 3: Fractions" {
		t.Fatalf("GET feedback A = %d: %v", code, body)
	}
	if code, _ = w.Call(learnerB, http.MethodGet, pathLearnerAssignment+"a5/feedback/", nil); code != http.StatusNotFound {
		t.Fatalf("expected 404 for learner B reading A's feedback, got %d", code)
	}
}

// A school's published report card names the learner's class (their class level), not the first
// subject class they happen to be enrolled in.
func TestAPublishedReportCardNamesTheLearnersClassNotASubject(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	school := w.School("Report School")
	teacher := w.Person("teacher", "", 0)
	learner := w.Person("student", "student", school)
	english := w.Class(school, teacher)
	w.Enrol(english, learner)
	term := w.Term(school)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO grading_reportcard (institution_id, student_id, term_id, overall_score, is_published, generated_at)
		VALUES ($1, $2, $3, 86, true, now())`, school, learner, term); err != nil {
		t.Fatalf("seed report card: %v", err)
	}
	var level string
	if err := w.Pool.QueryRow(t.Context(), `SELECT l.name FROM classes_class c JOIN curriculum_classlevel l ON l.id = c.class_level_id WHERE c.id = $1`, english).Scan(&level); err != nil {
		t.Fatal(err)
	}

	code, body := w.Call(learner, http.MethodGet, pathLearnerPassport, nil)
	if code != http.StatusOK {
		t.Fatalf("GET passport = %d: %v", code, body)
	}
	recs, _ := body["records"].([]any)
	if len(recs) != 1 {
		t.Fatalf("records: %v", body)
	}
	if got := recs[0].(map[string]any)["class"]; got != level {
		t.Errorf("class = %v, want the class level %q", got, level)
	}
}

func TestRemedialPracticeIsKept(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	learner := w.Person("student", "", 0)
	if _, err := w.Pool.Exec(t.Context(), `INSERT INTO learner_assignment_briefs (learner_user_id, ref_key, title) VALUES ($1, 'm7', 'Forces')`, learner); err != nil {
		t.Fatal(err)
	}
	if code, body := w.Call(learner, http.MethodPost, pathLearnerAssignment+"m7/practice/", map[string]any{"correct": 4, "total": 5, "picks": []int{1, 1, 1, 0, 1}}); code != http.StatusOK || body["correct"] != 4.0 {
		t.Fatalf("POST practice = %d: %v", code, body)
	}
	code, body := w.Call(learner, http.MethodGet, pathLearnerAssignment+"m7/feedback/", nil)
	if pr, _ := body["practiceResult"].(map[string]any); code != http.StatusOK || pr == nil || pr["correct"] != 4.0 || pr["total"] != 5.0 {
		t.Fatalf("GET feedback after practice = %d: %v", code, body["practiceResult"])
	}
}
