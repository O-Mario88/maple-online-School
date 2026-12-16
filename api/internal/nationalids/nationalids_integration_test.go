package nationalids

import (
	"context"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A Kenyan learner's KNEC Assessment Number and NEMIS UPI (docs/kenya-assessment-chain.md, A2). KNEC issues the
// Assessment Number at Grade 3 and it identifies the learner to Grade 12, so it belongs to the learner, not their
// class. The learner may give it; only their school's leaders or registrar confirm their KJSEA report.

func world(t *testing.T) *testkit.World {
	t.Helper()
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	return w
}

const own = "/api/v1/learner/national-ids/KE/"

func TestALearnerKeepsTheirKenyanNumbersAcrossGrades(t *testing.T) {
	w := world(t)
	learner := w.Person("student", "", 0)

	code, b := w.Call(learner, http.MethodGet, own, nil)
	if code != http.StatusOK || b["knec_assessment_number"] != "" || b["kjsea_report_verified"] != false {
		t.Fatalf("nothing recorded yet: %d %v", code, b)
	}
	code, b = w.Call(learner, http.MethodPut, own, map[string]any{"knec_assessment_number": "  ke-3001-2019 ", "nemis_upi": "ABC123X"})
	if code != http.StatusOK || b["knec_assessment_number"] != "KE-3001-2019" || b["nemis_upi"] != "ABC123X" {
		t.Fatalf("the learner gives their numbers, kept in capitals: %d %v", code, b)
	}
	// Moving from Grade 9 to Grade 10 changes the learner's class, not these numbers, which are kept per learner.
	if _, err := w.Pool.Exec(context.Background(), `INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, t.id, cl.id FROM curriculum_curriculumtrack t JOIN curriculum_educationlevel el ON el.track_id = t.id
		JOIN curriculum_classlevel cl ON cl.level_id = el.id WHERE t.code = 'KE_KICD_CBE' AND cl.name = 'Grade 10'`, learner); err != nil {
		t.Fatal(err)
	}
	if _, b = w.Call(learner, http.MethodGet, own, nil); b["knec_assessment_number"] != "KE-3001-2019" {
		t.Errorf("the numbers stay with the learner: %v", b)
	}
	for name, body := range map[string]map[string]any{
		"spaces inside":       {"knec_assessment_number": "KE 3001"},
		"too long":            {"knec_assessment_number": "K1234567890123456789012345678901234"},
		"a learner verifying": {"kjsea_report_verified": true},
	} {
		if code, b := w.Call(learner, http.MethodPut, own, body); code != http.StatusBadRequest {
			t.Errorf("%s is refused: %d %v", name, code, b)
		}
	}
	if code, _ := w.Call(learner, http.MethodGet, "/api/v1/learner/national-ids/UG/", nil); code != http.StatusNotFound {
		t.Errorf("only Kenya's numbers are kept: %d", code)
	}

	other := w.Person("student", "", 0)
	if code, b := w.Call(other, http.MethodPut, own, map[string]any{"knec_assessment_number": "KE-3001-2019"}); code != http.StatusConflict {
		t.Errorf("one Assessment Number belongs to one learner: %d %v", code, b)
	}
}

func TestOnlyTheLearnersSchoolConfirmsTheirKJSEAReport(t *testing.T) {
	w := world(t)
	school := w.School("Nairobi Senior")
	learner := w.Person("student", "student", school)
	registrar := w.Person("teacher", "registrar", school)
	teacher := w.Person("teacher", "subject_teacher", school)
	elsewhere := w.Person("teacher", "headteacher", w.School("Elsewhere"))
	path := func(s, l int64) string {
		return "/api/v1/schools/" + itoa(s) + "/learners/" + itoa(l) + "/national-ids/KE/"
	}
	confirm := map[string]any{"knec_assessment_number": "KE-77", "nemis_upi": "UPI77", "kjsea_report_verified": true}

	if code, _ := w.Call(teacher, http.MethodPut, path(school, learner), confirm); code != http.StatusForbidden {
		t.Errorf("a subject teacher does not register learners: %d", code)
	}
	if code, _ := w.Call(elsewhere, http.MethodPut, path(school, learner), confirm); code != http.StatusForbidden {
		t.Errorf("another school's head does not: %d", code)
	}
	code, b := w.Call(registrar, http.MethodPut, path(school, learner), confirm)
	if code != http.StatusOK || b["kjsea_report_verified"] != true || b["verified_by"] == "" {
		t.Fatalf("the registrar confirms the KJSEA report: %d %v", code, b)
	}
	if _, b := w.Call(learner, http.MethodGet, own, nil); b["knec_assessment_number"] != "KE-77" || b["kjsea_report_verified"] != true {
		t.Errorf("the learner sees what their school recorded: %v", b)
	}
	// A new number is a new identity to check: the confirmation no longer stands.
	if _, b := w.Call(learner, http.MethodPut, own, map[string]any{"knec_assessment_number": "KE-78"}); b["kjsea_report_verified"] != false {
		t.Errorf("changing the number clears the confirmation: %v", b)
	}
	if code, _ := w.Call(registrar, http.MethodPut, path(school, teacher), confirm); code != http.StatusNotFound {
		t.Errorf("only the school's own learners: %d", code)
	}
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }
