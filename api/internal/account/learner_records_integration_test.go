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
	h := NewHandler(w.Pool, w.Auth.RequireUser).WithSquadChat(true)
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
		INSERT INTO maple_shorts (slug, teacher_name, title, subject, duration_seconds, likes_count, board, video_url, status)
		VALUES ('sh-1', 'Ms. Achieng', 'Factorising Quadratics', 'Mathematics', 74, 120, 'x² + 5x + 6', '/media/sh-1.mp4', 'published')`); err != nil {
		t.Fatalf("seed short: %v", err)
	}
	// A squad's chat is open only in a squad that belongs to a class, where a teacher looks after it.
	squadSchool := w.School("Maths Crew School")
	mathsClass := w.Class(squadSchool, w.Person("teacher", "subject_teacher", squadSchool))
	w.Enrol(mathsClass, learnerA)
	var squadID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO study_squads (slug, name, subject, join_code, class_id)
		VALUES ('maths-crew', 'O-Level Maths Crew', 'Mathematics', 'MATH-1234', $1) RETURNING id`, mathsClass).Scan(&squadID); err != nil {
		t.Fatalf("seed squad: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO study_squad_members (squad_id, user_id, member_key, display_name)
		VALUES ($1, $2, 'daniel', 'Daniel Okello')`, squadID, learnerA); err != nil {
		t.Fatalf("seed squad member: %v", err)
	}
	w.OpenSquadChat(squadID)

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
	if s := shortsA[0].(map[string]any); s["video_url"] != "/media/sh-1.mp4" || s["board"] != "x² + 5x + 6" || s["locked"] != false {
		t.Errorf("a Short's own video: %v", s)
	}
	// Liking twice counts once; the other learner sees the count and not the like; taking it back is the count before.
	before := shortsA[0].(map[string]any)["likes"].(float64)
	for range 2 {
		if code, body = w.Call(learnerA, http.MethodPut, pathLearnerShorts+"sh-1/like/", map[string]any{"liked": true}); code != http.StatusOK || body["likes"] != before+1 || body["liked"] != true {
			t.Fatalf("like a Short = %d %v", code, body)
		}
	}
	_, body = w.Call(learnerB, http.MethodGet, pathLearnerShorts, nil)
	if s := body["shorts"].([]any)[0].(map[string]any); s["likes"] != before+1 || s["liked"] != false {
		t.Errorf("what another learner sees of a like: %v", s)
	}
	_, body = w.Call(learnerA, http.MethodGet, pathLearnerShorts, nil)
	if s := body["shorts"].([]any)[0].(map[string]any); s["liked"] != true {
		t.Errorf("the learner's own like: %v", s)
	}
	if code, body = w.Call(learnerA, http.MethodPut, pathLearnerShorts+"sh-1/like/", map[string]any{"liked": false}); code != http.StatusOK || body["likes"] != before {
		t.Errorf("take a like back = %d %v", code, body)
	}
	if code, _ = w.Call(learnerA, http.MethodPut, pathLearnerShorts+"none/like/", map[string]any{"liked": true}); code != http.StatusNotFound {
		t.Errorf("like a Short that is not there = %d", code)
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
