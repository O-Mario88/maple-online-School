package teacherlearners

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTeacherLearnersIndependentFlow(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	teacher := w.Person("teacher", "", 0)
	studentA := w.Person("student", "", 0)
	studentB := w.Person("student", "", 0)

	// 1. Empty state for new independent teacher (no school membership required).
	code, raw := w.Call(teacher, http.MethodGet, "/api/v1/teacher/learners/", nil)
	if code != http.StatusOK {
		t.Fatalf("empty GET = %d %v", code, raw)
	}
	cohorts, _ := raw["cohorts"].([]any)
	if len(cohorts) != 0 || raw["active_cohort"] != nil {
		t.Fatalf("expected empty cohorts, got %v", raw)
	}

	// 2. Non-teacher student gets 403 Forbidden.
	code, _ = w.Call(studentA, http.MethodGet, "/api/v1/teacher/learners/", nil)
	if code != http.StatusForbidden {
		t.Fatalf("student GET = %d, want 403", code)
	}

	// 3. Create cohort with custom competencies.
	code, created := w.Call(teacher, http.MethodPost, "/api/v1/teacher/learners/cohorts/", map[string]any{
		"title":        "O-Level Mathematics",
		"term":         "Term 3",
		"color_key":    "blue",
		"competencies": []string{"Algebra", "Trigonometry"},
	})
	if code != http.StatusCreated {
		t.Fatalf("POST cohort = %d %v", code, created)
	}
	cohortID := int64(created["id"].(float64))

	// Enroll both students in cohort.
	if _, err := w.Pool.Exec(context.Background(), `
		INSERT INTO teacher_cohort_students (cohort_id, student_id) VALUES ($1, $2), ($1, $3)
	`, cohortID, studentA, studentB); err != nil {
		t.Fatal(err)
	}

	// Fetch cohort to get competency IDs.
	code, raw = w.Call(teacher, http.MethodGet, "/api/v1/teacher/learners/?cohort="+strconv.FormatInt(cohortID, 10), nil)
	if code != http.StatusOK {
		t.Fatalf("GET cohort = %d %v", code, raw)
	}
	b, _ := json.Marshal(raw)
	var resp LearnersResponse
	if err := json.Unmarshal(b, &resp); err != nil {
		t.Fatal(err)
	}
	if len(resp.Competencies) != 2 || resp.KPIs.NoData != 2 {
		t.Fatalf("expected 2 competencies and 2 no_data students, got comps=%d kpis=%+v", len(resp.Competencies), resp.KPIs)
	}

	// 4. Upsert scores: studentA high (90, 86), studentB at risk (52, 48).
	for _, sc := range []struct {
		sid, cid int64
		score    int
	}{
		{studentA, resp.Competencies[0].ID, 90},
		{studentA, resp.Competencies[1].ID, 86},
		{studentB, resp.Competencies[0].ID, 52},
		{studentB, resp.Competencies[1].ID, 48},
	} {
		code, body := w.Call(teacher, http.MethodPut, "/api/v1/teacher/learners/scores/", map[string]any{
			"cohort_id":     cohortID,
			"student_id":    sc.sid,
			"competency_id": sc.cid,
			"score":         sc.score,
		})
		if code != http.StatusOK {
			t.Fatalf("PUT score = %d %v", code, body)
		}
	}

	// 5. A cohort of no school class has no curriculum to choose a pack from; its small group is the teacher's own list.
	code, body := w.Call(teacher, http.MethodPost, "/api/v1/teacher/learners/interventions/", map[string]any{
		"cohort_id":         cohortID,
		"student_ids":       []int64{studentB},
		"kind":              "intervention_pack",
		"summary":           "Sent Trigonometry remediation video + 5 targeted questions.",
		"competency_label":  "Trigonometry",
		"include_video":     true,
		"include_questions": true,
		"auto_assign":       true,
	})
	if code != http.StatusConflict {
		t.Fatalf("POST intervention pack = %d %v", code, body)
	}

	code, body = w.Call(teacher, http.MethodPost, "/api/v1/teacher/learners/interventions/", map[string]any{
		"cohort_id":        cohortID,
		"student_ids":      []int64{studentB},
		"kind":             "small_group",
		"summary":          "Added to Trigonometry Rescue Group.",
		"competency_label": "Trigonometry",
		"group_name":       "Trigonometry Rescue Group",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST small group = %d %v", code, body)
	}

	// 6. Verify final GET reflects KPIs, averages, interventions, and small group.
	code, raw = w.Call(teacher, http.MethodGet, "/api/v1/teacher/learners/", nil)
	if code != http.StatusOK {
		t.Fatalf("final GET = %d %v", code, raw)
	}
	b, _ = json.Marshal(raw)
	var final LearnersResponse
	if err := json.Unmarshal(b, &final); err != nil {
		t.Fatal(err)
	}
	if final.KPIs.OnTrack != 1 || final.KPIs.AtRisk != 1 || final.KPIs.NoData != 0 {
		t.Fatalf("unexpected KPIs: %+v", final.KPIs)
	}
	if len(final.Interventions) != 1 || len(final.Groups) != 1 || final.Groups[0].Name != "Trigonometry Rescue Group" {
		t.Fatalf("unexpected interventions/groups: ints=%d groups=%+v", len(final.Interventions), final.Groups)
	}
}

// TestCohortsStayInTheirSchool checks that the X-Maple-School header limits a
// two-school teacher's cohorts, and the marks and support they give, to that school.
func TestCohortsStayInTheirSchool(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	ctx := context.Background()

	a := w.School("Cohorts A")
	b := w.School("Cohorts B")
	teacher := w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('subject_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	classA := w.Class(a, teacher)
	classB := w.Class(b, teacher)
	in := func(school int64) map[string]string {
		return map[string]string{"X-Maple-School": strconv.FormatInt(school, 10)}
	}
	create := func(school, class int64) int64 {
		t.Helper()
		code, body := w.CallWithHeaders(teacher, http.MethodPost, "/api/v1/teacher/learners/cohorts/", map[string]any{
			"title": "Cohort", "class_id": class, "competencies": []string{"Algebra"},
		}, in(school))
		if code != http.StatusCreated {
			t.Fatalf("create cohort in %d = %d %v", school, code, body)
		}
		return int64(body["id"].(float64))
	}

	if code, _ := w.CallWithHeaders(teacher, http.MethodPost, "/api/v1/teacher/learners/cohorts/", map[string]any{
		"title": "Cohort", "class_id": classB,
	}, in(a)); code != http.StatusBadRequest {
		t.Fatalf("school A cohort on school B's class = %d, want 400", code)
	}
	cohortA := create(a, classA)
	cohortB := create(b, classB)

	code, body := w.CallWithHeaders(teacher, http.MethodGet, "/api/v1/teacher/learners/", nil, in(a))
	if code != http.StatusOK {
		t.Fatalf("GET learners in A = %d %v", code, body)
	}
	cohorts, _ := body["cohorts"].([]any)
	if len(cohorts) != 1 || int64(cohorts[0].(map[string]any)["id"].(float64)) != cohortA {
		t.Fatalf("school A cohorts = %v, want only %d", cohorts, cohortA)
	}
	code, body = w.Call(teacher, http.MethodGet, "/api/v1/teacher/learners/", nil)
	if cohorts, _ = body["cohorts"].([]any); code != http.StatusOK || len(cohorts) != 2 {
		t.Fatalf("no header = %d, %d cohorts, want both", code, len(cohorts))
	}

	// School B's cohort can't be marked or given support from school A.
	student := w.Person("student", "", 0)
	if code, _ := w.CallWithHeaders(teacher, http.MethodPut, "/api/v1/teacher/learners/scores/", map[string]any{
		"cohort_id": cohortB, "student_id": student, "competency_id": 1, "score": 50,
	}, in(a)); code != http.StatusNotFound {
		t.Fatalf("score school B cohort from A = %d, want 404", code)
	}
	if code, _ := w.CallWithHeaders(teacher, http.MethodPost, "/api/v1/teacher/learners/interventions/", map[string]any{
		"cohort_id": cohortB, "student_ids": []int64{student}, "kind": "check_in", "summary": "Help",
	}, in(a)); code != http.StatusNotFound {
		t.Fatalf("support school B cohort from A = %d, want 404", code)
	}
}

// TestUnsortedCohortsFollowTheTeachersSchools: a cohort tied to no school class and not made in the
// personal workspace shows in every workspace of a teacher at several schools until they move it.
func TestUnsortedCohortsFollowTheTeachersSchools(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	ctx := context.Background()

	a, b := w.School("Unsorted Cohorts A"), w.School("Unsorted Cohorts B")
	teacher := w.Person("teacher", "subject_teacher", a)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO institutions_institutionmembership
		(role, status, joined_at, institution_id, user_id) VALUES ('subject_teacher', 'active', now(), $1, $2)`, b, teacher); err != nil {
		t.Fatal(err)
	}
	classB := w.Class(b, teacher)
	var cohort int64
	if err := w.Pool.QueryRow(ctx, `INSERT INTO teacher_cohorts (teacher_id, title) VALUES ($1, 'Unsorted') RETURNING id`, teacher).Scan(&cohort); err != nil {
		t.Fatal(err)
	}
	in := func(ws string) map[string]string { return map[string]string{"X-Maple-School": ws} }
	sa, sb := strconv.FormatInt(a, 10), strconv.FormatInt(b, 10)
	shows := func(ws string) bool {
		t.Helper()
		code, body := w.CallWithHeaders(teacher, http.MethodGet, "/api/v1/teacher/learners/", nil, in(ws))
		if code != http.StatusOK {
			t.Fatalf("learners in %s = %d %v", ws, code, body)
		}
		for _, c := range body["cohorts"].([]any) {
			if int64(c.(map[string]any)["id"].(float64)) == cohort {
				return true
			}
		}
		return false
	}
	if !shows(sa) || !shows(sb) || !shows("personal") {
		t.Fatal("an unsorted cohort shows in every workspace of a two-school teacher")
	}
	path := "/api/v1/teacher/learners/cohorts/" + strconv.FormatInt(cohort, 10) + "/"
	if code, _ := w.CallWithHeaders(teacher, http.MethodPatch, path, map[string]any{"class_id": classB}, in(sa)); code != http.StatusBadRequest {
		t.Fatalf("moving into school B's class from school A = %d, want 400", code)
	}
	if code, body := w.CallWithHeaders(teacher, http.MethodPatch, path, map[string]any{"class_id": classB}, in(sb)); code != http.StatusOK {
		t.Fatalf("moving into school B's class = %d %v", code, body)
	}
	if shows(sa) || !shows(sb) || shows("personal") {
		t.Fatal("moved into school B's class, the cohort shows only in school B")
	}
	if code, _ := w.CallWithHeaders(teacher, http.MethodPatch, path, map[string]any{"personal": true}, in(sa)); code != http.StatusNotFound {
		t.Fatalf("moving school B's cohort from school A = %d, want 404", code)
	}
}
