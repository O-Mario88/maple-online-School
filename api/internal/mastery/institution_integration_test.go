package mastery

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The Academic Intelligence Centre sends Python one record for each of the school's own learners in each subject
// class: their stored mastery where the evidence is sufficient and nothing where it is not, their recorded
// attendance and their support plans. A learner outside the school is never sent, only the school's leaders ask,
// and a cohort under five has no average.
func TestInstitutionIntelligenceSendsOnlyTheSchoolsOwnLearners(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	scalar := func(q string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		return id
	}
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}

	school, other := w.School("Intelligence School"), w.School("Other School")
	w.Term(school)
	head := w.Person("institution", "headteacher", school)
	teacher := w.Person("teacher", "class_teacher", school)
	outsider := w.Person("institution", "headteacher", other)
	subject := scalar(`SELECT id FROM curriculum_subject WHERE name = 'Mathematics' ORDER BY id LIMIT 1`)
	offered := scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
	class := w.Class(school, teacher)
	small := w.Class(school, teacher)
	exec(`UPDATE classes_class SET institution_subject_id = $1, class_level_id = $2 WHERE id = $3`, offered, w.ClassLevelNamed("S3"), class)
	exec(`UPDATE classes_class SET institution_subject_id = $1, class_level_id = $2 WHERE id = $3`, offered, w.ClassLevelNamed("S4"), small)

	key := fmt.Sprintf("subject-%d", subject)
	mastery := func(learner int64, score float64, sufficiency string) {
		exec(`INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key, weighted_mastery_score, status, evidence_sufficiency)
			VALUES ($1, 'skill-test-1', $2, $3, 'developing', $4)`, learner, key, score, sufficiency)
	}
	// Six learners in the S3 class: five with sufficient evidence, one with none.
	var assessed []int64
	for i := range 5 {
		l := w.Person("student", "student", school)
		w.Enrol(class, l)
		mastery(l, float64(60+i*5), "sufficient")
		assessed = append(assessed, l)
	}
	unassessed := w.Person("student", "student", school)
	w.Enrol(class, unassessed)
	mastery(unassessed, 30, "insufficient")
	// Two learners in the S4 class: a cohort under five.
	var few []int64
	for range 2 {
		l := w.Person("student", "student", school)
		w.Enrol(small, l)
		mastery(l, 90, "sufficient")
		few = append(few, l)
	}
	// An independent learner and another school's learner, both with mastery, belong to neither class.
	independent := w.Person("student", "", 0)
	mastery(independent, 99, "sufficient")
	elsewhere := w.Person("student", "student", other)
	mastery(elsewhere, 99, "sufficient")
	// A learner who sits in the class without being a learner of the school is not the school's to count.
	guest := w.Person("student", "", 0)
	w.Enrol(class, guest)
	mastery(guest, 99, "sufficient")

	// Attendance: the first learner was present at one recorded lesson of two, and excused from a third.
	lesson := func() int64 {
		return scalar(`INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id)
			VALUES ('Lesson', 'enrolled', now() - interval '2 days', now() - interval '2 days', now(), $1) RETURNING id`, class)
	}
	first, second := lesson(), lesson()
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('present', 40, now() - interval '2 days', $1, $2)`, first, assessed[0])
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('absent', 0, now() - interval '1 day', $1, $2)`, second, assessed[0])
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('excused', 0, now() - interval '1 day', $1, $2)`, lesson(), assessed[0])
	// A support plan in progress for the second learner, and one that showed improvement for the third.
	plan := func(learner int64, status string, before, after any) {
		exec(`INSERT INTO learning_interventions (institution_id, created_by, learner_id, subject_key, title, objective, status, baseline_mastery_pct, reassessment_mastery_pct)
			VALUES ($1, $2, $3, $4, 'Support', 'Close the gap', $5, $6, $7)`, school, teacher, learner, key, status, before, after)
	}
	plan(assessed[1], "in_progress", 50, nil)
	plan(assessed[2], "improvement_demonstrated", 50, 72)
	everyone := append(append([]int64{unassessed, independent, elsewhere, guest}, assessed...), few...)
	t.Cleanup(func() {
		bySchool := []string{
			`DELETE FROM learning_interventions WHERE institution_id = $1`,
			`DELETE FROM lessons_lessonattendance WHERE lesson_id IN (SELECT id FROM lessons_lesson WHERE parent_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1))`,
			`DELETE FROM lessons_lesson WHERE parent_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`,
			`DELETE FROM classes_classenrollment WHERE enrolled_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`,
			`DELETE FROM classes_class WHERE institution_id = $1`,
			`DELETE FROM institutions_institutionsubject WHERE institution_id = $1`,
			`DELETE FROM scheduling_academicterm WHERE institution_id = $1`,
		}
		for _, q := range bySchool {
			if _, err := w.Pool.Exec(context.Background(), q, school); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM learner_skill_mastery WHERE learner_id = ANY($1)`, everyone); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})

	type record struct {
		LearnerID   string   `json:"learner_id"`
		Institution *string  `json:"institution_id"`
		Class       string   `json:"class_name"`
		Subject     string   `json:"subject_name"`
		Mastery     *float64 `json:"mastery_pct"`
		Sufficient  bool     `json:"has_sufficient_evidence"`
		Attendance  *float64 `json:"attendance_rate_pct"`
		Active      int      `json:"active_interventions"`
		Improved    bool     `json:"improved_after_intervention"`
	}
	var sent struct {
		Institution string   `json:"institution_id"`
		MinCohort   int      `json:"min_cohort_size"`
		Records     []record `json:"records"`
	}
	py := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/intelligence/institution" {
			http.NotFound(rw, r)
			return
		}
		if err := json.NewDecoder(r.Body).Decode(&sent); err != nil {
			t.Errorf("what Go sent Python: %v", err)
		}
		_, _ = rw.Write([]byte(`{"institution_id":"x","enrolled_learners":8,"class_subject_breakdown":[]}`))
	}))
	defer py.Close()

	r := chi.NewRouter()
	NewHandler(w.Pool, NewClient(py.URL), w.Auth.RequireUser).Mount(r)
	w.Router = r

	if status, _ := w.Call(teacher, http.MethodGet, pathInstitutionIntelligence, nil); status != http.StatusForbidden {
		t.Fatalf("a class teacher: got %d, want 403", status)
	}
	if status, _ := w.Call(outsider, http.MethodGet, fmt.Sprintf("%s?institution_id=%d", pathInstitutionIntelligence, school), nil); status != http.StatusForbidden {
		t.Fatalf("another school's head: got %d, want 403", status)
	}
	status, out := w.Call(head, http.MethodGet, pathInstitutionIntelligence, nil)
	if status != http.StatusOK || out["enrolled_learners"] != float64(8) {
		t.Fatalf("the head: %d %v", status, out)
	}

	if sent.Institution != fmt.Sprint(school) || sent.MinCohort != 5 {
		t.Errorf("sent for school %q with a minimum cohort of %d, want %d and 5", sent.Institution, sent.MinCohort, school)
	}
	if len(sent.Records) != 8 {
		t.Fatalf("sent %d records, want the 8 learners of the school: %+v", len(sent.Records), sent.Records)
	}
	byLearner := map[string]record{}
	for _, rec := range sent.Records {
		if rec.Institution == nil || *rec.Institution != fmt.Sprint(school) || rec.Subject != "Mathematics" {
			t.Errorf("a record outside the school or its subject: %+v", rec)
		}
		byLearner[rec.LearnerID] = rec
	}
	for _, id := range []int64{independent, elsewhere, guest} {
		if _, there := byLearner[fmt.Sprint(id)]; there {
			t.Errorf("learner %d is not the school's and was sent", id)
		}
	}
	one := byLearner[fmt.Sprint(assessed[0])]
	if one.Class != "S3" || !one.Sufficient || one.Mastery == nil || *one.Mastery != 60 || one.Attendance == nil || *one.Attendance != 50 {
		t.Errorf("the first learner: %+v (mastery %v, attendance %v)", one, shown(one.Mastery), shown(one.Attendance))
	}
	none := byLearner[fmt.Sprint(unassessed)]
	if none.Sufficient || none.Mastery != nil || none.Attendance != nil {
		t.Errorf("a learner without sufficient evidence carries no mastery, and no attendance without a register: %+v", none)
	}
	if got := byLearner[fmt.Sprint(assessed[1])]; got.Active != 1 || got.Improved {
		t.Errorf("a plan in progress: %+v", got)
	}
	if got := byLearner[fmt.Sprint(assessed[2])]; got.Active != 0 || !got.Improved {
		t.Errorf("a plan that showed improvement: %+v", got)
	}
}

func shown(f *float64) any {
	if f == nil {
		return nil
	}
	return *f
}

// With Python unreachable the centre says its analytics are pending and invents no figure.
func TestInstitutionIntelligenceInventsNothingWithoutPython(t *testing.T) {
	w := testkit.New(t)
	school := w.School("Pending School")
	head := w.Person("institution", "headteacher", school)
	r := chi.NewRouter()
	NewHandler(w.Pool, NewClient("http://127.0.0.1:1"), w.Auth.RequireUser).Mount(r)
	w.Router = r
	status, out := w.Call(head, http.MethodGet, pathInstitutionIntelligence, nil)
	if status != http.StatusOK || out["analytics_pending"] != true {
		t.Fatalf("got %d %v", status, out)
	}
	for _, figure := range []string{"average_mastery_pct", "average_attendance_pct", "evidence_coverage_pct"} {
		if v, there := out[figure]; there && v != nil {
			t.Errorf("%s was answered as %v without Python", figure, v)
		}
	}
	if list, _ := out["class_subject_breakdown"].([]any); len(list) != 0 {
		t.Errorf("a breakdown without Python: %v", list)
	}
}
