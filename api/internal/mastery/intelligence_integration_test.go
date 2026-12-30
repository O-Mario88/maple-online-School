package mastery

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// intelWorld is a learner in one teacher's class with two topics, some marked work, a watched video, an attended live
// class and stored mastery: what the Intervention Centre and the parent's weekly report are read from.
type intelWorld struct {
	w                               *testkit.World
	learner, teacher, parent, class int64
	subjectName                     string
	topics                          [2]int64
}

func newIntelWorld(t *testing.T) intelWorld {
	t.Helper()
	w := testkit.New(t)
	ctx := context.Background()
	r := chi.NewRouter()
	NewHandler(w.Pool, nil, w.Auth.RequireUser).Mount(r)
	w.Router = r
	iw := intelWorld{w: w}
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
	school := w.School("Intelligence school")
	iw.learner = w.Person("student", "student", school)
	iw.teacher = w.Person("teacher", "subject_teacher", school)
	iw.parent = w.Person("parent", "", 0)
	w.LinkParent(iw.parent, iw.learner, "approved")
	iw.subjectName = fmt.Sprintf("Physics %d", iw.learner)
	subject := scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, iw.subjectName)
	offered := scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
	level := w.ClassLevel()
	track := scalar(`SELECT e.track_id FROM curriculum_classlevel l JOIN curriculum_educationlevel e ON e.id = l.level_id WHERE l.id = $1`, level)
	version := scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('intel-test', false, current_date, $1) RETURNING id`, track)
	iw.topics[0] = scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Measurement', 1, $1, $2) RETURNING id`, level, subject)
	iw.topics[1] = scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Motion', 2, $1, $2) RETURNING id`, level, subject)
	iw.class = w.Class(school, iw.teacher)
	exec(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, iw.class)
	w.Enrol(iw.class, iw.learner)

	// A video lesson watched to the end (10 minutes), and a live class held yesterday attended for 30 minutes.
	video := scalar(`INSERT INTO lessons_lesson (title, access_mode, kind, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ('Speed', 'published', 'video', now() - interval '2 days', now() - interval '2 days', now(), $1, $2) RETURNING id`, iw.class, iw.topics[1])
	exec(`INSERT INTO lesson_watch_progress (user_id, lesson_id, seconds, completed, watched_at) VALUES ($1, $2, 600, true, now() - interval '1 day')`, iw.learner, video)
	live := scalar(`INSERT INTO lessons_lesson (title, access_mode, kind, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ('Velocity live', 'published', 'video', now() - interval '1 day', now() - interval '3 days', now(), $1, $2) RETURNING id`, iw.class, iw.topics[1])
	exec(`INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity, enrolled_count, status, artifact_sync_status, lesson_id)
		VALUES ('https://example.test/m', 'teams', now() - interval '1 day', 40, 30, 1, 'completed', 'synced', $1)`, live)
	exec(`INSERT INTO lessons_lessonattendance (status, duration_minutes, recorded_at, lesson_id, student_id) VALUES ('present', 30, now() - interval '1 day', $1, $2)`, live, iw.learner)

	// This week: a Motion assignment marked 10/20 (below the 80% mark), a Measurement one passed 18/20, one awaiting
	// marking, an exercise fully passed and a practice paper at 8/10 (its 60 minutes count as learning time).
	assess := func(title string, topic int64) int64 {
		return scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, builder_config, topic_id, created_by_id)
			VALUES ('assignment', 'teacher', 20, now(), '', true, $1, '{}', $2, $3) RETURNING id`, title, topic, iw.teacher)
	}
	mark := func(assessment int64, score int) {
		sub := scalar(`INSERT INTO assessments_submission (status, answers_data, assessment_id, student_id, submitted_at) VALUES ('graded', '{}', $1, $2, now()) RETURNING id`, assessment, iw.learner)
		exec(`INSERT INTO grading_graderecord (score, graded_at, submission_id, rubric_scores, quick_comments) VALUES ($1, now(), $2, '{}', '{}')`, score, sub)
	}
	mark(assess("Motion homework", iw.topics[1]), 10)
	mark(assess("Measurement homework", iw.topics[0]), 18)
	exec(`INSERT INTO assessments_submission (status, answers_data, assessment_id, student_id, submitted_at) VALUES ('submitted', '{}', $1, $2, now())`,
		assess("Motion quiz", iw.topics[1]), iw.learner)
	exercise := scalar(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at)
		VALUES ('Motion practice', $1, $2, $3, $4, 'standard', 'maple', 'published', now()) RETURNING id`, version, level, subject, iw.topics[1])
	exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked) VALUES ($1, $2, '{}', '{}', 5, 5, true)`, exercise, iw.learner)
	paper := scalar(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
		VALUES ('intel-test', $1, 2025, 'Paper 1', 'UCE', $2, 'Phy', 'Section A', 60) RETURNING id`, fmt.Sprintf("intel-%d", iw.learner), iw.subjectName)
	exec(`INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed) VALUES ($1, $2, '{}', 10, 8, 10, true)`, iw.learner, paper)

	// Stored mastery: Measurement mastered at 90 (up from 80 this week), Motion getting started at 40 (up from 30).
	key := fmt.Sprintf("subject-%d", subject)
	skill := func(topic int64) string { return fmt.Sprintf("skill-%s-t%d", key, topic) }
	exec(`INSERT INTO learner_skill_mastery (learner_id, skill_code, subject_key, weighted_mastery_score, status, latest_evidence_at)
		VALUES ($1, $2, $3, 90, 'mastered', now()), ($1, $4, $3, 40, 'getting_started', now())`, iw.learner, skill(iw.topics[0]), key, skill(iw.topics[1]))
	exec(`INSERT INTO learner_mastery_history (learner_id, skill_code, previous_score, updated_score, previous_status, updated_status, trigger_event_id, policy_version, recorded_at)
		VALUES ($1, $2, 30, 40, 'getting_started', 'getting_started', 'e1', 1, now() - interval '1 day'),
		       ($1, $3, 80, 90, 'developing', 'mastered', 'e2', 1, now() - interval '2 days')`, iw.learner, skill(iw.topics[1]), skill(iw.topics[0]))

	t.Cleanup(func() {
		ctx := context.Background()
		lessons := []int64{video, live}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM academic_access_audit_logs WHERE target_learner = $1`, iw.learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learner_mastery_history WHERE learner_id = $1`, iw.learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learner_skill_mastery WHERE learner_id = $1`, iw.learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM practice_papers WHERE id = $1`, paper)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exercises WHERE id = $1`, exercise)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM grading_graderecord WHERE submission_id IN (SELECT id FROM assessments_submission WHERE student_id = $1)`, iw.learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessments_submission WHERE student_id = $1`, iw.learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessments_assessment WHERE created_by_id = $1`, iw.teacher)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM live_sessions_livesession WHERE lesson_id = ANY($1)`, lessons)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM lessons_lessonattendance WHERE lesson_id = ANY($1)`, lessons)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM lesson_watch_progress WHERE lesson_id = ANY($1)`, lessons)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM lessons_lesson WHERE id = ANY($1)`, lessons)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, iw.topics[:])
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_curriculumversion WHERE id = $1`, version)
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = $1`, subject)
	})
	return iw
}

func number(t *testing.T, m map[string]any, key string) float64 {
	t.Helper()
	v, ok := m[key].(float64)
	if !ok {
		t.Fatalf("%s = %v (%T)", key, m[key], m[key])
	}
	return v
}

// The Intervention Centre's support case is the learner's own record in the subject the teacher teaches them, not a
// made-up learner (Edwin, 17 Dec 2026): their weakest topic worked on, and their study in that class.
func TestTheTeachersSupportCaseComesFromTheLearnersRecords(t *testing.T) {
	iw := newIntelWorld(t)
	var name string
	if err := iw.w.Pool.QueryRow(context.Background(), `SELECT full_name FROM accounts_user WHERE id = $1`, iw.learner).Scan(&name); err != nil {
		t.Fatal(err)
	}
	code, body := iw.w.Call(iw.teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/learners/%d/intelligence/", iw.learner), nil)
	if code != http.StatusOK {
		t.Fatalf("support case = %d %v", code, body)
	}
	if body["learner_name"] != name || body["subject_name"] != iw.subjectName || body["topic_name"] != "Motion" {
		t.Errorf("support case is for %v in %v, %v", body["learner_name"], body["subject_name"], body["topic_name"])
	}
	if strings.Contains(fmt.Sprint(body), "Daniel") || strings.Contains(fmt.Sprint(body), "Senior 3") {
		t.Errorf("support case carries made-up figures: %v", body)
	}
	if got := number(t, body, "topic_mastery_pct"); got != 40 {
		t.Errorf("topic mastery = %v, want Motion's stored 40", got)
	}
	eng, _ := body["engagement"].(map[string]any)
	want := map[string]float64{
		"active_study_minutes": 40, "videos_completed": 1, "videos_total": 2, "live_classes_attended": 1,
		"live_classes_eligible": 1, "exercises_fully_passed": 1, "exercises_required": 1,
		"assignments_qualifying": 0, "assignments_required": 1,
	}
	for k, v := range want {
		if got := number(t, eng, k); got != v {
			t.Errorf("engagement %s = %v, want %v", k, got, v)
		}
	}
	// Without the analytics engine there is no analysis to show, rather than a made-up one.
	if body["analytics_pending"] != true || body["support_profile"] != nil {
		t.Errorf("analysis without the engine = %v, %v", body["analytics_pending"], body["support_profile"])
	}
}

// The parent's weekly report is the child's week from their records (Edwin, 17 Dec 2026).
func TestTheParentsWeeklyReportComesFromTheChildsWeek(t *testing.T) {
	iw := newIntelWorld(t)
	code, body := iw.w.Call(iw.parent, http.MethodGet, fmt.Sprintf("/api/v1/parent/children/%d/intelligence/", iw.learner), nil)
	if code != http.StatusOK {
		t.Fatalf("weekly report = %d %v", code, body)
	}
	if body["restricted_answers_shown"] != false || body["private_notes_shown"] != false || body["peer_messages_shown"] != false {
		t.Errorf("the weekly report must keep restricted answers, private notes and peer chat out: %v", body)
	}
	week, _ := body["weekly_report"].(map[string]any)
	if title, _ := week["title"].(string); title != "Test’s Week in Learning" {
		t.Errorf("title = %q", title)
	}
	if strings.Contains(fmt.Sprint(week), "Daniel") || strings.Contains(fmt.Sprint(week), "Senior 3") {
		t.Errorf("weekly report carries made-up figures: %v", week)
	}
	a, _ := week["achievements"].(map[string]any)
	want := map[string]float64{
		"active_learning_minutes": 100, "videos_completed": 1, "live_classes_attended": 1, "live_classes_eligible": 1,
		"assignments_passed": 1, "assignments_awaiting_marking": 1, "exercises_fully_passed": 1,
		"past_papers_passed": 1, "study_squad_contributions": 0, "new_skills_mastered": 1, "books_completed": 0,
	}
	for k, v := range want {
		if got := number(t, a, k); got != v {
			t.Errorf("achievement %s = %v, want %v", k, got, v)
		}
	}
	imp, _ := week["academic_improvement"].(map[string]any)
	if number(t, imp, "current_mastery_pct") != 65 || number(t, imp, "previous_mastery_pct") != 55 || number(t, imp, "delta_pts") != 10 {
		t.Errorf("improvement = %v, want 55 → 65", imp)
	}

	// Another parent gets nothing.
	stranger := iw.w.Person("parent", "", 0)
	if code, _ := iw.w.Call(stranger, http.MethodGet, fmt.Sprintf("/api/v1/parent/children/%d/intelligence/", iw.learner), nil); code != http.StatusForbidden {
		t.Errorf("another parent = %d", code)
	}
}

// What a parent and the teacher's case read of a squad is what a teacher confirmed, never how much was written (audit of
// 24 December 2026, F-65).
func TestSquadMessagesAreNotCountedAsLearning(t *testing.T) {
	iw := newIntelWorld(t)
	ctx := context.Background()
	scalar := func(q string, args ...any) (id int64) {
		t.Helper()
		if err := iw.w.Pool.QueryRow(ctx, q, args...).Scan(&id); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
		return id
	}
	squad := scalar(`INSERT INTO study_squads (slug, name, class_id) VALUES ('intel-' || $1::text, 'Motion squad', $2) RETURNING id`, fmt.Sprint(iw.learner), iw.class)
	t.Cleanup(func() { _, _ = iw.w.Pool.Exec(ctx, `DELETE FROM study_squads WHERE id = $1`, squad) })
	say := func(text string, parent *int64) int64 {
		return scalar(`INSERT INTO study_squad_messages (squad_id, sender_user_id, sender_key, body, parent_id) VALUES ($1, $2, 'me', $3, $4) RETURNING id`, squad, iw.learner, text, parent)
	}
	counted := func() (float64, string) {
		t.Helper()
		_, body := iw.w.Call(iw.parent, http.MethodGet, fmt.Sprintf("/api/v1/parent/children/%d/intelligence/", iw.learner), nil)
		week, _ := body["weekly_report"].(map[string]any)
		a, _ := week["achievements"].(map[string]any)
		return number(t, a, "study_squad_contributions"), fmt.Sprint(week["study_squad_summary"])
	}

	first := say("Speed is distance over time.", nil)
	second := say("So 60 km in 2 hours is 30 km/h.", &first)
	say("ok", nil)
	if n, words := counted(); n != 0 || words != "Nothing confirmed by a teacher yet this week." {
		t.Errorf("three messages nobody confirmed = %v, %q", n, words)
	}

	verify := `UPDATE study_squad_messages SET verified_at = now() WHERE id = ANY($1)`
	if _, err := iw.w.Pool.Exec(ctx, verify, []int64{first, second}); err != nil {
		t.Fatal(err)
	}
	if n, words := counted(); n != 1 || words != "1 explanation or piece of group work confirmed by a teacher this week." {
		t.Errorf("two confirmed messages of one discussion = %v, %q", n, words)
	}
	if _, err := iw.w.Pool.Exec(ctx, `UPDATE study_squad_messages SET removed_at = now() WHERE id = ANY($1)`, []int64{first, second}); err != nil {
		t.Fatal(err)
	}
	if n, _ := counted(); n != 0 {
		t.Errorf("messages taken away still count: %v", n)
	}
}

// "Publish Intervention" said the learner gets the activities in My Plan and the parent a summary, and kept only a line
// in the teacher's record (acceptance audit, A12).
func TestAPublishedInterventionReachesTheLearnerAndTheParent(t *testing.T) {
	iw := newIntelWorld(t)
	ctx := context.Background()
	var exercise int64
	if err := iw.w.Pool.QueryRow(ctx, `INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at)
		SELECT 'Speed and time', v.id, t.class_level_id, t.subject_id, t.id, 'foundation', 'maple', 'published', now()
		FROM curriculum_topic t JOIN curriculum_classlevel l ON l.id = t.class_level_id JOIN curriculum_educationlevel e ON e.id = l.level_id
		JOIN curriculum_curriculumversion v ON v.track_id = e.track_id WHERE t.id = $1 LIMIT 1 RETURNING id`, iw.topics[1]).Scan(&exercise); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM study_recommendations WHERE author_id = $1`, `DELETE FROM msg_threads WHERE staff_id = $1`, `DELETE FROM learning_interventions WHERE created_by = $1`} {
			_, _ = iw.w.Pool.Exec(ctx, q, iw.teacher)
		}
		_, _ = iw.w.Pool.Exec(ctx, `DELETE FROM exercises WHERE id = $1`, exercise)
	})
	_, about := iw.w.Call(iw.teacher, http.MethodGet, fmt.Sprintf("/api/v1/teacher/learners/%d/intelligence/", iw.learner), nil)
	code, body := iw.w.Call(iw.teacher, http.MethodPost, pathInterventions, map[string]any{
		"learner_id": iw.learner, "subject_key": strings.ToLower(iw.subjectName), "topic_id": about["topic_id"], "title": "Motion support",
		"objective": "Work alone on Motion.", "support_activities": []string{"Practise"}, "parent_summary": "Extra guided practice on Motion has been set.",
	})
	if code != http.StatusCreated || body["parent_told"] != true || !strings.Contains(fmt.Sprint(body["study"]), "Speed and time") {
		t.Fatalf("publish = %d %v", code, body)
	}
	if n := iw.w.Notes(iw.learner, "study"); n != 1 {
		t.Errorf("the learner was told %d times, want once", n)
	}
	if n := iw.w.Notes(iw.parent, "message"); n != 1 {
		t.Errorf("the parent was told %d times, want once", n)
	}
	code, body = iw.w.Call(iw.teacher, http.MethodPatch, fmt.Sprintf("/api/v1/interventions/%v/", body["id"]), map[string]any{"activities_completed": 1, "activities_total": 1})
	if code != http.StatusOK {
		t.Errorf("follow it up = %d %v", code, body)
	}
}
