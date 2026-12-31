package mastery

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// A learner's class teacher and verified parent read the learner's Skill Tree mastery and learning time (Edwin, 17 Dec
// 2026); a teacher who doesn't teach them, a parent without an approved link and another learner get nothing.
func TestTheLearnersTeacherAndParentReadTheirMasteryAndNobodyElse(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, nil, w.Auth.RequireUser).Mount(r)
	w.Router = r

	school := w.School("Mastery viewer school")
	learner := w.Person("student", "student", school)
	teacher := w.Person("teacher", "subject_teacher", school)
	otherTeacher := w.Person("teacher", "subject_teacher", school)
	parent := w.Person("parent", "", 0)
	pendingParent := w.Person("parent", "", 0)
	other := w.Person("student", "student", school)
	w.Enrol(w.Class(school, teacher), learner)
	w.LinkParent(parent, learner, "approved")
	w.LinkParent(pendingParent, learner, "pending")
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM academic_access_audit_logs WHERE target_learner = $1`, learner)
	})

	mastery := fmt.Sprintf("/api/v1/learners/%d/mastery/", learner)
	activity := fmt.Sprintf("/api/v1/learners/%d/activity/?tz=Africa/Kampala", learner)
	for _, viewer := range []int64{teacher, parent} {
		if code, body := w.Call(viewer, http.MethodGet, mastery, nil); code != http.StatusOK || body["learner_id"] != fmt.Sprint(learner) {
			t.Errorf("viewer %d reading the learner's mastery = %d %v", viewer, code, body)
		}
		if code, body := w.Call(viewer, http.MethodGet, activity, nil); code != http.StatusOK || body["days"] == nil {
			t.Errorf("viewer %d reading the learner's learning time = %d %v", viewer, code, body)
		}
	}
	// The teacher's mastery summary counts only their own learners: the learner's skill, never the other learner's.
	ctx := context.Background()
	mine, theirs := fmt.Sprintf("viewer-mine-%d", learner), fmt.Sprintf("viewer-theirs-%d", learner)
	for _, row := range []struct {
		learner int64
		skill   string
	}{{learner, mine}, {other, theirs}} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key, weighted_mastery_score, status)
			VALUES ($1, $2, 'mathematics', 90, 'mastered')`, row.learner, row.skill); err != nil {
			t.Fatal(err)
		}
	}
	// A skill with nothing assessed in it has no average and nobody assessed (audit A10).
	untried := fmt.Sprintf("viewer-untried-%d", learner)
	if _, err := w.Pool.Exec(ctx, `INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key) VALUES ($1, $2, 'mathematics')`, learner, untried); err != nil {
		t.Fatal(err)
	}
	_, summary := w.Call(teacher, http.MethodGet, "/api/v1/teacher/mastery/", nil)
	skills := map[string]bool{}
	for _, s := range summary["skills"].([]any) {
		if row := s.(map[string]any); row["skill_code"] == untried && (row["average_mastery_pct"] != nil || row["learners_assessed"] != 0.0) {
			t.Errorf("a skill nobody was assessed on: %v", row)
		}
	}
	for _, s := range summary["skills"].([]any) {
		skills[s.(map[string]any)["skill_code"].(string)] = true
	}
	if !skills[mine] || skills[theirs] {
		t.Errorf("teacher's mastery summary: has their learner's skill %v, another learner's %v", skills[mine], skills[theirs])
	}

	for _, stranger := range []int64{otherTeacher, pendingParent, other} {
		if code, _ := w.Call(stranger, http.MethodGet, mastery, nil); code != http.StatusNotFound {
			t.Errorf("user %d reading the learner's mastery = %d", stranger, code)
		}
		if code, _ := w.Call(stranger, http.MethodGet, activity, nil); code != http.StatusNotFound {
			t.Errorf("user %d reading the learner's learning time = %d", stranger, code)
		}
	}
}

// A teacher reads only the subjects they teach the learner, each by its topics (Edwin, 17 Dec 2026); the learner
// themself and their parent read every subject.
func TestATeacherReadsOnlyTheSubjectsTheyTeachTheLearner(t *testing.T) {
	w := testkit.New(t)
	ctx := context.Background()
	h := NewHandler(w.Pool, nil, w.Auth.RequireUser)
	scalar := func(q string, args ...any) int64 {
		t.Helper()
		var id int64
		if err := w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		return id
	}
	school := w.School("Taught subjects school")
	learner := w.Person("student", "student", school)
	maths, science := w.Person("teacher", "subject_teacher", school), w.Person("teacher", "subject_teacher", school)
	level := w.ClassLevel()
	var topics, offerings, subjects []int64
	subjectTaughtBy := func(teacher int64, name string) int64 {
		subject := scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, fmt.Sprintf("%s %d", name, learner))
		offered := scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
		subjects, offerings = append(subjects, subject), append(offerings, offered)
		topics = append(topics, scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ($1, 1, $2, $3) RETURNING id`, name+" topic", level, subject))
		class := w.Class(school, teacher)
		if _, err := w.Pool.Exec(ctx, `UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, class); err != nil {
			t.Fatal(err)
		}
		w.Enrol(class, learner)
		return subject
	}
	mathsSubject := subjectTaughtBy(maths, "Maths")
	scienceSubject := subjectTaughtBy(science, "Science")
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, topics)
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = ANY($1)`, offerings)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = ANY($1)`, offerings)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = ANY($1)`, subjects)
	})

	names := func(taughtBy int64) []string {
		skills, err := h.learnerSkills(ctx, learner, "", 1, taughtBy)
		if err != nil {
			t.Fatal(err)
		}
		out := []string{}
		for _, s := range skills {
			out = append(out, s.TopicName)
		}
		return out
	}
	if got := fmt.Sprint(names(0)); got != "[Maths topic Science topic]" {
		t.Errorf("every subject = %s", got)
	}
	if got := fmt.Sprint(names(maths)); got != "[Maths topic]" {
		t.Errorf("the maths teacher reads %s", got)
	}
	if got := fmt.Sprint(names(science)); got != "[Science topic]" {
		t.Errorf("the science teacher reads %s", got)
	}

	// While the analytics engine is away, the last stored mastery is served: still only the teacher's subject.
	for _, key := range []int64{mathsSubject, scienceSubject} {
		if _, err := w.Pool.Exec(ctx, `INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key, status) VALUES ($1, $2, $3, 'developing')`,
			learner, fmt.Sprintf("skill-%d", key), fmt.Sprintf("subject-%d", key)); err != nil {
			t.Fatal(err)
		}
	}
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM academic_access_audit_logs WHERE target_learner = $1`, learner)
	})
	_, body := w.Call(maths, http.MethodGet, fmt.Sprintf("/api/v1/learners/%d/mastery/", learner), nil)
	stored := []string{}
	for _, sk := range body["skills"].([]any) {
		stored = append(stored, sk.(map[string]any)["subject_key"].(string))
	}
	if fmt.Sprint(stored) != fmt.Sprintf("[subject-%d]", mathsSubject) {
		t.Errorf("the maths teacher reads stored mastery in %v", stored)
	}
}
