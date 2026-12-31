package mastery

import (
	"context"
	"fmt"
	"maps"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The snapshot sent to the analytics engine holds the topics of the learner's own classes, and files each mark under
// the topic it tests: an assignment and an exercise under their topic, a past paper's questions under the topics
// they test.
func TestSnapshotFilesEvidenceUnderItsTopic(t *testing.T) {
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
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := w.Pool.Exec(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}

	school := w.School("Mastery School")
	teacher := w.Person("teacher", "teacher", school)
	learner := w.Person("student", "student", school)
	name := fmt.Sprintf("Mastery Test %d", learner)
	subject := scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, name)
	other := scalar(`INSERT INTO curriculum_subject (name) VALUES ($1) RETURNING id`, name+" Other")
	offered := scalar(`INSERT INTO institutions_institutionsubject (is_offered, institution_id, subject_id) VALUES (true, $1, $2) RETURNING id`, school, subject)
	level := w.ClassLevel()
	track := scalar(`SELECT e.track_id FROM curriculum_classlevel l JOIN curriculum_educationlevel e ON e.id = l.level_id WHERE l.id = $1`, level)
	version := scalar(`INSERT INTO curriculum_curriculumversion (version_label, is_active, release_date, track_id) VALUES ('mastery-test', false, current_date, $1) RETURNING id`, track)
	sets := scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Sets', 1, $1, $2) RETURNING id`, level, subject)
	quadratics := scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Quadratic Equations', 2, $1, $2) RETURNING id`, level, subject)
	notMine := scalar(`INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id) VALUES ('Not My Class', 1, $1, $2) RETURNING id`, level, other)
	class := w.Class(school, teacher)
	exec(`UPDATE classes_class SET class_level_id = $1, institution_subject_id = $2 WHERE id = $3`, level, offered, class)
	w.Enrol(class, learner)

	assessment := scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, builder_config, topic_id, created_by_id)
		VALUES ('assignment', 'teacher', 20, now(), '', true, 'Quadratics homework', '{}', $1, $2) RETURNING id`, quadratics, teacher)
	submission := scalar(`INSERT INTO assessments_submission (status, answers_data, assessment_id, student_id, submitted_at) VALUES ('graded', '{}', $1, $2, now()) RETURNING id`, assessment, learner)
	exec(`INSERT INTO grading_graderecord (score, graded_at, submission_id, rubric_scores, quick_comments) VALUES (18, now(), $1, '{}', '{}')`, submission)
	exercise := scalar(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at)
		VALUES ('Sets practice', $1, $2, $3, $4, 'standard', 'maple', 'published', now()) RETURNING id`, version, level, subject, sets)
	exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked) VALUES ($1, $2, '{}', '{}', 3, 5, true)`, exercise, learner)
	// Handing a try in shows the answers, so the full marks of the next one are not the learner's own yet.
	exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, score, max_score, checked) VALUES ($1, $2, '{}', '{}', 5, 5, true)`, exercise, learner)
	// Full marks the learner gave themselves against the model answer.
	written := scalar(`INSERT INTO exercises (title, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at)
		VALUES ('Sets explained', $1, $2, $3, $4, 'standard', 'maple', 'published', now()) RETURNING id`, version, level, subject, sets)
	exec(`INSERT INTO exercise_attempts (exercise_id, learner_id, answers, results, self_checks, score, max_score, checked) VALUES ($1, $2, '{}', '{}', '{"1": true}', 5, 5, true)`, written, learner)
	paper := scalar(`INSERT INTO practice_papers (board, subject, year, paper, exam, subject_name, subject_short, section, minutes)
		VALUES ('mastery-test', $1, 2025, 'Paper 1', 'UCE', $2, 'Test', 'Section A', 60) RETURNING id`, fmt.Sprintf("mastery-%d", learner), name)
	// A question is on the topic it is tied to, whatever its own title says.
	for n, topic := range []any{sets, sets, quadratics, nil} {
		exec(`INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic, topic_id)
			VALUES ($1, $2, 'Q', ARRAY['a', 'b'], 0, 'knowledge', '{}', '{"title": "Sets", "meta": ""}', $3)`, paper, n+1, topic)
	}
	// Right on questions 1 and 3, wrong on 2, unanswered 4.
	exec(`INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed) VALUES ($1, $2, '{"1": 0, "2": 1, "3": 0}', 3, 2, 4, true)`, learner, paper)
	// A written question on Sets says nothing of the topic until its teacher has marked it.
	exec(`INSERT INTO practice_questions (paper_id, n, text, options, answer, domain, scheme, topic, topic_id, kind, marks, guide)
		VALUES ($1, 5, 'Explain', '{}', 0, 'skills', '{}', '{"title": "Sets", "meta": ""}', $2, 'written', 3, '[{"says": "Names the sets", "marks": 3}]')`, paper, sets)
	// The same paper again, once its answers had been shown.
	exec(`INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed) VALUES ($1, $2, '{"1": 0, "2": 0, "3": 0, "4": 0}', 4, 4, 4, true)`, learner, paper)
	// A timed mock still being sat is no evidence yet, so nothing gives its marks away.
	exec(`INSERT INTO practice_attempts (user_id, paper_id, answers, answered, correct, total, completed, mode, ends_at)
		VALUES ($1, $2, '{"1": 1, "2": 1, "3": 1}', 3, 0, 4, false, 'mock', now() + interval '1 hour')`, learner, paper)

	// Work on the topic the learner is given but has not begun, a draft, and another class's work.
	set := func(title string, published bool, to int64) int64 {
		id := scalar(`INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, builder_config, topic_id, created_by_id)
			VALUES ('assignment', 'teacher', 20, now(), '', $1, $2, '{}', $3, $4) RETURNING id`, published, title, quadratics, teacher)
		exec(`INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, id, to)
		return id
	}
	extra := []int64{set("Given", true, class), set("Draft", false, class), set("Another class", true, w.Class(school, teacher))}
	outcome := func(description string) int64 {
		return scalar(`INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id) VALUES ($1, $2, $3) RETURNING id`, description, version, quadratics)
	}
	solves, explains := outcome("Solves by factors"), outcome("Explains the roots")
	judged := func(outcome int64, level, ago string) {
		exec(`INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, verified_by, recorded_at)
			VALUES ($1, $2, $3, 'activity_of_integration', 1, $4, now() - $5::interval)`, learner, outcome, level, teacher, ago)
	}
	judged(solves, "developing", "2 days")
	judged(solves, "demonstrating", "1 day")
	// An activity on the topic a teacher marked 9 out of 10 (audit A09); the mark it corrected no longer counts.
	rubric := scalar(`INSERT INTO assessment_rubrics (title, origin) VALUES ('Roof', 'maple_formative') RETURNING id`)
	criterion := scalar(`INSERT INTO assessment_rubric_criteria (rubric_id, position, name, descriptor_further_practice, descriptor_developing, descriptor_demonstrating, max_marks)
		VALUES ($1, 1, 'Method', 'a', 'b', 'c', 10) RETURNING id`, rubric)
	activity := scalar(`INSERT INTO learning_activities (kind, title, curriculum_version_id, class_level_id, subject_id, rubric_id, origin)
		VALUES ('integration', 'A roof', $1, $2, $3, $4, 'maple') RETURNING id`, version, level, subject, rubric)
	exec(`INSERT INTO learning_activity_topics (activity_id, topic_id) VALUES ($1, $2)`, activity, quadratics)
	attempt := scalar(`INSERT INTO activity_attempts (activity_id, learner_id) VALUES ($1, $2) RETURNING id`, activity, learner)
	for _, m := range []struct {
		marks    int
		replaced string
	}{{4, "now()"}, {9, "NULL"}} {
		x := scalar(`INSERT INTO activity_assessments (attempt_id, outcome, superseded_at) VALUES ($1, 'assessed', `+m.replaced+`) RETURNING id`, attempt)
		exec(`INSERT INTO activity_assessment_criteria (assessment_id, criterion_id, level, marks) VALUES ($1, $2, 'demonstrating', $3)`, x, criterion, m.marks)
	}
	exec(`INSERT INTO assessment_rubric_lines (assessment_id, position, name, weight, levels, competency_id) VALUES ($1, 1, 'Method', 100, 4, $2)`, assessment, solves)

	t.Cleanup(func() {
		topics := []int64{sets, quadratics, notMine}
		_, _ = w.Pool.Exec(ctx, `DELETE FROM competency_evidence WHERE learner_id = $1`, learner)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM activity_attempts WHERE id = $1`, attempt)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM learning_activities WHERE id = $1`, activity)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessment_rubrics WHERE id = $1`, rubric)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessment_rubric_lines WHERE assessment_id = $1`, assessment)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topiccompetency WHERE id = ANY($1)`, []int64{solves, explains})
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessments_assessment WHERE id = ANY($1)`, extra)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM practice_papers WHERE id = $1`, paper)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM exercises WHERE id = ANY($1)`, []int64{exercise, written})
		_, _ = w.Pool.Exec(ctx, `DELETE FROM grading_graderecord WHERE submission_id = $1`, submission)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessments_submission WHERE id = $1`, submission)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM assessments_assessment WHERE id = $1`, assessment)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE id = ANY($1)`, topics)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_curriculumversion WHERE id = $1`, version)
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE institution_subject_id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE id = $1`, offered)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE id = ANY($1)`, []int64{subject, other})
	})

	req, err := h.gatherAuthoritativeSnapshot(ctx, identity.User{ID: learner, Role: "student"}, "", 0)
	if err != nil {
		t.Fatalf("snapshot: %v", err)
	}
	skill := func(topic int64) string { return fmt.Sprintf("skill-subject-%d-t%d", subject, topic) }
	var topics []string
	for _, s := range req.Skills {
		topics = append(topics, s.TopicName)
	}
	if fmt.Sprint(topics) != "[Sets Quadratic Equations]" {
		t.Errorf("the topics of the learner's own classes, in order: %v", topics)
	}
	plans := map[string][3]int{}
	for _, s := range req.Skills {
		plans[s.TopicName] = [3]int{s.EvidencePlan.PublishedAssignments, s.EvidencePlan.PublishedExercises, s.EvidencePlan.PublishedPastPapers}
	}
	if want := map[string][3]int{"Sets": {0, 2, 1}, "Quadratic Equations": {2, 0, 1}}; !maps.Equal(plans, want) {
		t.Errorf("work published for the learner on each topic (assignments, exercises, papers) = %v, want %v", plans, want)
	}
	var curriculum string
	if err := w.Pool.QueryRow(ctx, `SELECT COALESCE(NULLIF(display_name, ''), name) FROM curriculum_curriculumtrack WHERE id = $1`, track).Scan(&curriculum); err != nil {
		t.Fatal(err)
	}
	second := req.Skills[1]
	if second.CurriculumID != curriculum || second.CurriculumVersion != "mastery-test" || !strings.HasPrefix(second.SourceReference, curriculum) {
		t.Errorf("the topic's own curriculum = %q %q %q, want %s", second.CurriculumID, second.CurriculumVersion, second.SourceReference, curriculum)
	}
	if fmt.Sprint(second.LearningOutcomeIDs) != fmt.Sprintf("[%d %d]", solves, explains) {
		t.Errorf("the topic's outcomes = %v", second.LearningOutcomeIDs)
	}
	if len(req.Practicals) != 1 || req.Practicals[0].OutcomeID != fmt.Sprint(solves) || req.Practicals[0].Level != "demonstrating" ||
		!req.Practicals[0].Demonstrated || !req.Practicals[0].TeacherVerified || req.Practicals[0].SkillID != skill(quadratics) {
		t.Errorf("the teacher's latest level on each outcome = %+v", req.Practicals)
	}
	if len(req.Assignments) == 2 {
		if a := req.Assignments[1]; a.AssignmentID != fmt.Sprintf("activity-%d", activity) || a.SkillID != skill(quadratics) || *a.Marks != 9 || *a.MaxMarks != 10 || a.IsRequired || !a.ValidlyMarked {
			t.Errorf("the marked activity counts beside the required work, by the mark that stands: %+v", a)
		}
	}
	if len(req.Assignments) != 2 || req.Assignments[0].SkillID != skill(quadratics) || *req.Assignments[0].Marks != 18 || fmt.Sprint(req.Assignments[0].OutcomeIDs) != fmt.Sprintf("[%d]", solves) {
		t.Errorf("the assignment is filed under its topic: %+v", req.Assignments)
	}
	byExercise := map[string]ExercisePayload{}
	for _, e := range req.Exercises {
		byExercise[e.ExerciseID] = e
	}
	if e := byExercise[fmt.Sprint(exercise)]; len(req.Exercises) != 2 || e.SkillID != skill(sets) || e.CorrectResponses != 3 || !e.Completed || !e.IsIndependent {
		t.Errorf("the exercise is filed under its topic by the try made before its answers were shown: %+v", req.Exercises)
	}
	if e := byExercise[fmt.Sprint(written)]; e.IsIndependent {
		t.Errorf("marks the learner gave themselves are sent as independent work: %+v", e)
	}
	byTopic := map[string]PastPaperPayload{}
	for _, p := range req.PastPapers {
		byTopic[p.SkillID] = p
	}
	if p, ok := byTopic[skill(sets)]; len(req.PastPapers) != 2 || !ok || *p.TopicMarksObtained != 1 || *p.TopicMaxMarks != 2 || p.MarksObtained != 2 || p.MaxMarks != 4 || p.PaperSource != "maple_practice" {
		t.Errorf("the paper counts toward Sets by its Sets questions: %+v", req.PastPapers)
	}
	if p, ok := byTopic[skill(quadratics)]; !ok || *p.TopicMarksObtained != 1 || *p.TopicMaxMarks != 1 {
		t.Errorf("and toward Quadratic Equations by its one question: %+v", req.PastPapers)
	}
}
