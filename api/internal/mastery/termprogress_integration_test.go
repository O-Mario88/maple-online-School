package mastery

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The parent's Fees & learning progress page shows the child's term from their records (Edwin, 18 Dec 2026): the live
// classes they came to, the skills they have mastered, the work they passed, the books they finished and the subject
// whose mark rose most this term.
func TestTheParentsTermProgressComesFromTheChildsTerm(t *testing.T) {
	iw := newIntelWorld(t)
	ctx := context.Background()
	var school, subject int64
	if err := iw.w.Pool.QueryRow(ctx, `SELECT c.institution_id, s.subject_id FROM classes_class c
		JOIN institutions_institutionsubject s ON s.id = c.institution_subject_id WHERE c.id = $1`, iw.class).Scan(&school, &subject); err != nil {
		t.Fatal(err)
	}
	var term, earlier int64
	if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ('Term 3 2026', current_date - 30, current_date + 30, true, $1) RETURNING id`, school).Scan(&term); err != nil {
		t.Fatal(err)
	}
	if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ('Term 2 2026', current_date - 150, current_date - 60, false, $1) RETURNING id`, school).Scan(&earlier); err != nil {
		t.Fatal(err)
	}
	// The subject's mark this term: 62 three weeks ago, 78 now.
	var grade int64
	if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO grading_subjectgrade (formative_score, summative_score, total_score, finalized_at, assigned_class_id, student_id, term_id, subject_id)
		VALUES (62, 62, 62, now(), $1, $2, $3, $4) RETURNING id`, iw.class, iw.learner, term, subject).Scan(&grade); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{
		`UPDATE grading_subjectgrade_history SET recorded_at = now() - interval '21 days' WHERE subjectgrade_id = $1`,
		`UPDATE grading_subjectgrade SET total_score = 78 WHERE id = $1`,
	} {
		if _, err := iw.w.Pool.Exec(ctx, q, grade); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM grading_subjectgrade WHERE id = $1`, grade)
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM scheduling_academicterm WHERE id = ANY($1)`, []int64{term, earlier})
	})

	// A live class the learner was excused from isn't one they missed.
	var excused int64
	if err := iw.w.Pool.QueryRow(ctx, `WITH l AS (INSERT INTO lessons_lesson (title, access_mode, scheduled_at, created_at, parent_class_id)
		  VALUES ('Excused', 'draft', now() - interval '2 days', now(), $1) RETURNING id),
		s AS (INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id)
		  SELECT 'https://example.test/x', 'google_meet', now() - interval '2 days', 40, 30, 1, 'completed', 'synced', id FROM l),
		a AS (INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) SELECT 'excused', 0, now(), id, $2 FROM l)
		SELECT id FROM l`, iw.class, iw.learner).Scan(&excused); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM lessons_lessonattendance WHERE lesson_id = $1`, `DELETE FROM live_sessions_livesession WHERE lesson_id = $1`, `DELETE FROM lessons_lesson WHERE id = $1`} {
			_, _ = iw.w.Pool.Exec(context.Background(), q, excused)
		}
	})

	path := fmt.Sprintf("/api/v1/parent/children/%d/term-progress/", iw.learner)
	code, body := iw.w.Call(iw.parent, http.MethodGet, path, nil)
	if code != http.StatusOK {
		t.Fatalf("term progress = %d %v", code, body)
	}
	want := map[string]float64{
		"live_attended": 1, "live_held": 1, "skills_mastered": 1, "assignments_passed": 1, "assignments_marked": 2, "books_read": 0,
	}
	for k, v := range want {
		if got := number(t, body, k); got != v {
			t.Errorf("%s = %v, want %v", k, got, v)
		}
	}
	var fullName, level string
	if err := iw.w.Pool.QueryRow(ctx, `SELECT u.full_name, l.name FROM accounts_user u, classes_class c JOIN curriculum_classlevel l ON l.id = c.class_level_id
		WHERE u.id = $1 AND c.id = $2`, iw.learner, iw.class).Scan(&fullName, &level); err != nil {
		t.Fatal(err)
	}
	if body["child_full_name"] != fullName || body["level"] != level {
		t.Errorf("child = %v / %v, want %s / %s", body["child_full_name"], body["level"], fullName, level)
	}
	if tm, _ := body["term"].(map[string]any); tm["name"] != "Term 3 2026" || number(t, tm, "id") != float64(term) {
		t.Errorf("term = %v, want the one under way", body["term"])
	}
	if terms, _ := body["terms"].([]any); len(terms) != 2 {
		t.Errorf("terms = %v, want both of the school's", body["terms"])
	}
	h, _ := body["highlight"].(map[string]any)
	if h["subject"] != iw.subjectName || number(t, h, "from_pct") != 62 || number(t, h, "to_pct") != 78 {
		t.Errorf("highlight = %v, want %s from 62 to 78", h, iw.subjectName)
	}
	// The prompt names the topic of the child's latest passed work in that subject, and no made-up pronoun.
	if p, _ := body["home_prompt"].(string); p != "Ask Test to walk you through Measurement." {
		t.Errorf("home prompt = %q", p)
	}

	// Skills mastered are the Skill Tree's key skills: the outcomes a teacher last assessed at Demonstrating, and on a
	// topic with no outcomes the skills the engine reads as mastered. An outcome demonstrated on Motion adds one; once
	// Measurement has an outcome (still developing) its skill the engine mastered no longer counts.
	var track int64
	if err := iw.w.Pool.QueryRow(ctx, `SELECT e.track_id FROM classes_class c JOIN curriculum_classlevel l ON l.id = c.class_level_id
		JOIN curriculum_educationlevel e ON e.id = l.level_id WHERE c.id = $1`, iw.class).Scan(&track); err != nil {
		t.Fatal(err)
	}
	var version, motion, measurement int64
	if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id)
		VALUES ('test-term-progress', true, current_date, $1) RETURNING id`, track).Scan(&version); err != nil {
		t.Fatal(err)
	}
	for topic, id := range map[int64]*int64{iw.topics[1]: &motion, iw.topics[0]: &measurement} {
		if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id)
			VALUES ('An outcome', $1, $2) RETURNING id`, version, topic).Scan(id); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_topiccompetency WHERE id = ANY($1)`, []int64{motion, measurement})
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM curriculum_curriculumversion WHERE id = $1`, version)
	})
	for _, ev := range []struct {
		outcome int64
		level   string
	}{{motion, "developing"}, {motion, "demonstrating"}, {measurement, "developing"}} {
		if _, err := iw.w.Pool.Exec(ctx, `INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, verified_by)
			VALUES ($1, $2, $3, 'project', 1, $4)`, iw.learner, ev.outcome, ev.level, iw.teacher); err != nil {
			t.Fatal(err)
		}
	}
	if _, now := iw.w.Call(iw.parent, http.MethodGet, path, nil); number(t, now, "skills_mastered") != 1 {
		t.Errorf("skills mastered with outcomes = %v, want the one outcome demonstrated", now["skills_mastered"])
	}
	if _, err := iw.w.Pool.Exec(ctx, `DELETE FROM curriculum_topiccompetency WHERE id = $1`, measurement); err != nil {
		t.Fatal(err)
	}
	if _, now := iw.w.Call(iw.parent, http.MethodGet, path, nil); number(t, now, "skills_mastered") != 2 {
		t.Errorf("skills mastered = %v, want the outcome demonstrated and Measurement's skill", now["skills_mastered"])
	}

	// An earlier term has none of this term's work.
	_, before := iw.w.Call(iw.parent, http.MethodGet, fmt.Sprintf("%s?term=%d", path, earlier), nil)
	if number(t, before, "live_held") != 0 || number(t, before, "assignments_marked") != 0 || before["highlight"] != nil {
		t.Errorf("an earlier term = %v", before)
	}

	// An earlier term counts the same key skills: the outcome first demonstrated in it, and Measurement's skill mastered
	// in it. Motion's skill does not count beside its outcome, when the engine comes to read it as mastered too.
	for _, q := range []string{
		`UPDATE competency_evidence SET recorded_at = now() - interval '90 days' WHERE learner_id = $1`,
		`UPDATE learner_mastery_history SET recorded_at = now() - interval '90 days' WHERE learner_id = $1`,
		`UPDATE learner_mastery_history SET updated_status = 'mastered' WHERE learner_id = $1`,
	} {
		if _, err := iw.w.Pool.Exec(ctx, q, iw.learner); err != nil {
			t.Fatal(err)
		}
		if strings.HasPrefix(q, "UPDATE competency_evidence") {
			continue
		}
		_, before = iw.w.Call(iw.parent, http.MethodGet, fmt.Sprintf("%s?term=%d", path, earlier), nil)
		if number(t, before, "skills_mastered") != 2 {
			t.Errorf("skills mastered in the earlier term = %v, want 2 (after %s)", before["skills_mastered"], q)
		}
	}

	// Another parent gets nothing; nor does a term of another school.
	stranger := iw.w.Person("parent", "", 0)
	if code, _ := iw.w.Call(stranger, http.MethodGet, path, nil); code != http.StatusForbidden {
		t.Errorf("another parent = %d", code)
	}
	other := iw.w.School("Another school")
	var theirs int64
	if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ('Term 3 2026', current_date - 30, current_date + 30, true, $1) RETURNING id`, other).Scan(&theirs); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = iw.w.Pool.Exec(context.Background(), `DELETE FROM scheduling_academicterm WHERE id = $1`, theirs)
	})
	if code, _ := iw.w.Call(iw.parent, http.MethodGet, fmt.Sprintf("%s?term=%d", path, theirs), nil); code != http.StatusNotFound {
		t.Errorf("another school's term = %d", code)
	}
}
