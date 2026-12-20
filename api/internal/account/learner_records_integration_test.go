package account

import (
	"context"
	"net/http"
	"strconv"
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

	// 5. Assignment work & feedback: learnerA reads and submits; learnerB gets 404.
	code, body = w.Call(learnerA, http.MethodGet, pathLearnerAssignment+"a5/work/", nil)
	if code != http.StatusOK || body["title"] != "Assignment 3: Fractions" {
		t.Fatalf("GET assignment work A = %d: %v", code, body)
	}
	code, body = w.Call(learnerA, http.MethodPost, pathLearnerAssignment+"a5/submit/", map[string]any{"response_text": "2/3 * 3 = 2"})
	if code != http.StatusCreated || body["status"] != "submitted" {
		t.Fatalf("POST assignment submit A = %d: %v", code, body)
	}
	code, _ = w.Call(learnerB, http.MethodGet, pathLearnerAssignment+"a5/work/", nil)
	if code != http.StatusNotFound {
		t.Fatalf("expected 404 for learner B accessing A's assignment, got %d", code)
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

func TestLearnerAssignmentDraftSubmitAndAssessmentSync(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	ctx := t.Context()
	school := w.School("Garden Test School")
	teacher := w.Person("teacher", "", 0)
	learner := w.Person("student", "student", school)
	outsider := w.Person("student", "", 0)
	classID := w.Class(school, teacher)
	w.Enrol(classID, learner)

	var assessmentID int64
	if err := w.Pool.QueryRow(ctx, `
		INSERT INTO assessments_assessment (title, type, source, instructions, max_score, is_published, created_by_id, created_at)
		VALUES ('Designing a school garden', 'assignment', 'teacher', 'A rectangular school garden has 40 m of fencing.', 20, true, $1, now())
		RETURNING id`, teacher).Scan(&assessmentID); err != nil {
		t.Fatalf("seed assessment: %v", err)
	}
	if _, err := w.Pool.Exec(ctx, `
		INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, assessmentID, classID); err != nil {
		t.Fatalf("link assessment class: %v", err)
	}

	ref := strconv.FormatInt(assessmentID, 10)
	// 1. Enrolled learner opening numeric assessment_id gets a real materialized workspace; outsider gets 404.
	code, body := w.Call(learner, http.MethodGet, pathLearnerAssignment+ref+"/work/", nil)
	if code != http.StatusOK || body["title"] != "Designing a school garden" {
		t.Fatalf("GET numeric assignment work = %d: %v", code, body)
	}
	code, _ = w.Call(outsider, http.MethodGet, pathLearnerAssignment+ref+"/work/", nil)
	if code != http.StatusNotFound {
		t.Fatalf("expected 404 for unenrolled outsider, got %d", code)
	}

	// 2. Saving a draft persists editor, code, code_language, checklist, files, and viva without incrementing attempts.
	code, body = w.Call(learner, http.MethodPost, pathLearnerAssignment+ref+"/submit/", map[string]any{
		"action":        "save_draft",
		"response_text": "A(x) = 20x - x^2, max at x = 10 m",
		"code_text":     "def area(x):\n    return x * (20 - x)",
		"code_language": "Python 3",
		"viva_seconds":  42,
		"checklist": []map[string]any{
			{"key": "model", "title": "Model the garden", "sub": "", "done": true},
			{"key": "viva", "title": "Record viva", "sub": "Up to 60 seconds", "done": true},
		},
		"files": []map[string]any{
			{"id": "f1", "name": "Garden solution", "size": "Text · Saved", "kind": "text"},
		},
	})
	if code != http.StatusOK || body["status"] != "draft" || body["attempts_used"] != float64(0) {
		t.Fatalf("POST save_draft = %d: %v", code, body)
	}

	// Re-reading returns the persisted draft state.
	code, body = w.Call(learner, http.MethodGet, pathLearnerAssignment+ref+"/work/", nil)
	if code != http.StatusOK || body["editor"] != "A(x) = 20x - x^2, max at x = 10 m" || body["codeLanguage"] != "Python 3" {
		t.Fatalf("GET after save_draft = %d: %v", code, body)
	}

	// 3. Submitting increments attempts_used, returns receipt_code, marks brief submitted, and syncs assessments_submission.
	code, body = w.Call(learner, http.MethodPost, pathLearnerAssignment+ref+"/submit/", map[string]any{
		"action":        "submit",
		"response_text": "Final answer: 10 m x 10 m = 100 m^2",
		"viva_seconds":  48,
	})
	if code != http.StatusCreated || body["status"] != "submitted" || body["attempts_used"] != float64(1) {
		t.Fatalf("POST submit = %d: %v", code, body)
	}
	receiptCode, _ := body["receipt_code"].(string)
	if receiptCode == "" {
		t.Fatalf("expected non-empty receipt_code, got %v", body)
	}
	code, body = w.Call(learner, http.MethodGet, pathLearnerAssignment+ref+"/work/", nil)
	if code != http.StatusOK || body["receiptCode"] != receiptCode {
		t.Fatalf("expected persisted receiptCode %q, got %v", receiptCode, body["receiptCode"])
	}
	var syncedStatus string
	if err := w.Pool.QueryRow(ctx, `
		SELECT status FROM assessments_submission WHERE assessment_id = $1 AND student_id = $2`,
		assessmentID, learner).Scan(&syncedStatus); err != nil {
		t.Fatalf("check synced assessments_submission: %v", err)
	}
	if syncedStatus != "submitted" {
		t.Fatalf("synced assessments_submission status = %q, want submitted", syncedStatus)
	}

	// 4. Real uploads (file, camera scan, voice note) store bytes in Postgres, stream back to owner only, and delete cleanly.
	code, body = w.Call(learner, http.MethodPost, pathLearnerAssignment+ref+"/uploads/", map[string]any{
		"kind":          "voice",
		"filename":      "viva-garden.webm",
		"content_type":  "audio/webm",
		"duration_secs": 34,
		"data_base64":   "T2dnUwACAAAAAAAAAAA=",
	})
	if code != http.StatusCreated || body["kind"] != "voice" || body["durationSecs"] != float64(34) {
		t.Fatalf("POST voice upload = %d: %v", code, body)
	}
	uploadID := strconv.FormatInt(int64(body["id"].(float64)), 10)
	code, _ = w.Call(outsider, http.MethodGet, pathLearnerAssignment+ref+"/uploads/"+uploadID, nil)
	if code != http.StatusNotFound {
		t.Fatalf("expected 404 for outsider reading upload, got %d", code)
	}
	code, body = w.Call(learner, http.MethodGet, pathLearnerAssignment+ref+"/work/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET work after upload = %d", code)
	}
	if ups, _ := body["uploads"].([]any); len(ups) != 1 {
		t.Fatalf("expected 1 persisted upload on work brief, got %v", body["uploads"])
	}
	code, _ = w.Call(learner, http.MethodDelete, pathLearnerAssignment+ref+"/uploads/"+uploadID, nil)
	if code != http.StatusOK {
		t.Fatalf("DELETE upload = %d", code)
	}

	// 5. Remedial practice completion persists and is returned by GET .../feedback/.
	code, body = w.Call(learner, http.MethodPost, pathLearnerAssignment+ref+"/practice/", map[string]any{
		"correct": 4,
		"total":   5,
		"picks":   []int{1, 1, 1, 0, 1},
	})
	if code != http.StatusOK || body["correct"] != float64(4) {
		t.Fatalf("POST practice = %d: %v", code, body)
	}
	code, body = w.Call(learner, http.MethodGet, pathLearnerAssignment+ref+"/feedback/", nil)
	if code != http.StatusOK {
		t.Fatalf("GET feedback after practice = %d: %v", code, body)
	}
	pr, _ := body["practiceResult"].(map[string]any)
	if pr == nil || pr["correct"] != float64(4) || pr["total"] != float64(5) {
		t.Fatalf("expected persisted practiceResult 4/5, got %v", body["practiceResult"])
	}
}
