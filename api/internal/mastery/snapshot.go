package mastery

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// maxTopics bounds the topics one snapshot carries: a learner's classes hold far fewer.
const maxTopics = 300

// maxEvidence bounds each kind of evidence read for one snapshot, newest first.
const maxEvidence = 300

// learnerSkills is one skill for each topic of the learner's active classes: the topics of each class's subject at
// its class level, in the curriculum's order. A subject filter (its key or name) narrows them to that subject.
// learnerSkills are the topics of the learner's subjects, one skill each; with taughtBy only the subjects that teacher
// teaches the learner.
func (h *Handler) learnerSkills(ctx context.Context, learner int64, subjectFilter string, policyVersion int, taughtBy int64) ([]SkillPayload, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT DISTINCT 'subject-' || s.id, s.name, COALESCE(cl.name, ''), t.id, t.name, COALESCE(t.term, 0), t."order",
		       COALESCE(NULLIF(k.display_name, ''), k.name, ''),
		       COALESCE((SELECT v.version_label FROM curriculum_topiccompetency o JOIN curriculum_curriculumversion v ON v.id = o.curriculum_version_id
		                 WHERE o.topic_id = t.id ORDER BY v.release_date DESC NULLS LAST, v.id DESC LIMIT 1), ''),
		       ARRAY(SELECT o.id::text FROM curriculum_topiccompetency o WHERE o.topic_id = t.id ORDER BY o.id)
		FROM classes_classenrollment e
		JOIN classes_class c ON c.id = e.enrolled_class_id
		JOIN institutions_institutionsubject i ON i.id = c.institution_subject_id
		JOIN curriculum_topic t ON t.subject_id = i.subject_id AND t.class_level_id = c.class_level_id
		JOIN curriculum_subject s ON s.id = t.subject_id
		LEFT JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = cl.level_id
		LEFT JOIN curriculum_curriculumtrack k ON k.id = el.track_id
		WHERE e.student_id = $1 AND e.status = 'active'
		  AND ($2 = '' OR 'subject-' || s.id = $2 OR lower(s.name) = lower($2))
		  AND ($4::bigint = 0 OR c.teacher_id = $4)
		ORDER BY s.name, t."order", t.id
		LIMIT $3`, learner, subjectFilter, maxTopics, taughtBy)
	if err != nil {
		return nil, fmt.Errorf("learner topics: %w", err)
	}
	defer rows.Close()
	topics := []learnerTopic{}
	ids := []int64{}
	for rows.Next() {
		var t learnerTopic
		var order int
		if err := rows.Scan(&t.SubjectKey, &t.Subject, &t.Class, &t.ID, &t.Name, &t.Term, &order, &t.Curriculum, &t.Version, &t.Outcomes); err != nil {
			return nil, fmt.Errorf("learner topic: %w", err)
		}
		topics, ids = append(topics, t), append(ids, t.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("learner topics: %w", err)
	}
	work, err := h.publishedWork(ctx, learner, ids)
	if err != nil {
		return nil, err
	}
	skills := make([]SkillPayload, 0, len(topics))
	for _, t := range topics {
		skills = append(skills, topicSkill(t, work[t.ID], policyVersion))
	}
	return skills, nil
}

// learnerTopic is a topic of the learner's classes with the curriculum it belongs to and its learning outcomes.
type learnerTopic struct {
	ID                        int64
	Name, SubjectKey, Subject string
	Class                     string
	Term                      int
	Curriculum, Version       string
	Outcomes                  []string
}

func topicSkill(t learnerTopic, work published, policyVersion int) SkillPayload {
	skillID := fmt.Sprintf("skill-%s-t%d", t.SubjectKey, t.ID)
	termLabel := "Term 1"
	if t.Term > 0 {
		termLabel = fmt.Sprintf("Term %d", t.Term)
	}
	return SkillPayload{
		SkillID:            skillID,
		CurriculumID:       t.Curriculum,
		CurriculumVersion:  t.Version,
		AcademicClass:      t.Class,
		SubjectKey:         t.SubjectKey,
		SubjectName:        t.Subject,
		Term:               termLabel,
		TopicID:            strconv.FormatInt(t.ID, 10),
		TopicName:          t.Name,
		Title:              t.Name,
		Description:        fmt.Sprintf("Demonstrate competency in %s (%s).", t.Name, t.Subject),
		LearningOutcomeIDs: t.Outcomes,
		SourceReference:    strings.Join(strings.Fields(t.Curriculum+" "+t.Class+" "+t.Subject), " "),
		EvidencePlan: &EvidencePlanPayload{
			SkillID:              skillID,
			RequiredAssignments:  requiredOfEach,
			PublishedAssignments: work.Assignments,
			RequiredExercises:    requiredOfEach,
			PublishedExercises:   work.Exercises,
			RequiredPastPapers:   requiredOfEach,
			PublishedPastPapers:  work.PastPapers,
			PolicyVersion:        policyVersion,
		},
	}
}

// learnerAssignments is the learner's work on assessments set on their topics, each under its own topic; work not
// yet marked counts as awaiting marking.
func (h *Handler) learnerAssignments(ctx context.Context, learnerKey string, learner int64, topics []int64, byTopic map[int64]SkillPayload) ([]AssignmentPayload, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT sub.assessment_id, a.topic_id, gr.score::float8, a.max_score::float8, sub.submitted_at
		FROM assessments_submission sub
		JOIN assessments_assessment a ON a.id = sub.assessment_id
		LEFT JOIN grading_graderecord gr ON gr.submission_id = sub.id
		WHERE sub.student_id = $1 AND a.topic_id = ANY($2)
		ORDER BY sub.submitted_at DESC NULLS LAST
		LIMIT $3`, learner, topics, maxEvidence)
	if err != nil {
		return nil, fmt.Errorf("learner assignments: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (AssignmentPayload, error) {
		var assessment, topic int64
		var score, maxScore *float64
		var submittedAt *time.Time
		if err := row.Scan(&assessment, &topic, &score, &maxScore, &submittedAt); err != nil {
			return AssignmentPayload{}, fmt.Errorf("learner assignment: %w", err)
		}
		marked := score != nil && maxScore != nil && *maxScore > 0
		status := "awaiting_marking"
		if marked {
			status = "marked"
		}
		sk := byTopic[topic]
		return AssignmentPayload{
			AssignmentID:  strconv.FormatInt(assessment, 10),
			LearnerID:     learnerKey,
			SkillID:       sk.SkillID,
			SubjectKey:    sk.SubjectKey,
			TopicID:       sk.TopicID,
			Status:        status,
			Marks:         score,
			MaxMarks:      maxScore,
			Revision:      1,
			IsRequired:    true,
			ValidlyMarked: marked,
			AssessedAt:    rfc3339(submittedAt),
		}, nil
	})
}

// learnerExercises is the learner's first try at each exercise on their topics, scored by marks: handing a try in shows
// the answers, so a later one is practice. A score the learner gave themselves against the model answer is not
// independent evidence either.
func (h *Handler) learnerExercises(ctx context.Context, learnerKey string, learner int64, topics []int64, byTopic map[int64]SkillPayload) ([]ExercisePayload, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT DISTINCT ON (x.id) x.id, x.topic_id, at.score, at.max_score, at.submitted_at, at.checked, at.self_checks = '{}'::jsonb
		FROM exercise_attempts at
		JOIN exercises x ON x.id = at.exercise_id
		WHERE at.learner_id = $1 AND x.topic_id = ANY($2)
		  -- One set to show where they started has shown them its answers, so nothing on it is evidence.
		  AND NOT EXISTS (SELECT 1 FROM exercise_attempts d WHERE d.exercise_id = x.id AND d.learner_id = $1 AND d.diagnostic)
		ORDER BY x.id, at.id
		LIMIT $3`, learner, topics, maxEvidence)
	if err != nil {
		return nil, fmt.Errorf("learner exercises: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (ExercisePayload, error) {
		var exercise, topic int64
		var score, maxScore int
		var submittedAt time.Time
		var checked, markedByMaple bool
		if err := row.Scan(&exercise, &topic, &score, &maxScore, &submittedAt, &checked, &markedByMaple); err != nil {
			return ExercisePayload{}, fmt.Errorf("learner exercise: %w", err)
		}
		sk := byTopic[topic]
		return ExercisePayload{
			ExerciseID:         strconv.FormatInt(exercise, 10),
			LearnerID:          learnerKey,
			SkillID:            sk.SkillID,
			SubjectKey:         sk.SubjectKey,
			TopicID:            sk.TopicID,
			QuestionsPresented: maxScore,
			QuestionsAnswered:  maxScore,
			CorrectResponses:   score,
			Revision:           1,
			IsRequired:         true,
			IsIndependent:      markedByMaple,
			Completed:          checked,
			CompletedAt:        rfc3339(&submittedAt),
		}, nil
	})
}

// learnerPastPapers is the learner's first sitting of each past paper, once for every one of their topics its questions
// test (practice_questions.topic_id), with the marks on that topic's questions. A sitting kept without its answers says
// nothing of any topic. A finished sitting shows the paper's answers, so a later one is practice.
func (h *Handler) learnerPastPapers(ctx context.Context, learnerKey string, learner int64, topics []int64, byTopic map[int64]SkillPayload) ([]PastPaperPayload, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT a.paper_id, t.id, a.correct, a.total, a.completed, a.created_at,
		       count(*) AS topic_total,
		       count(*) FILTER (WHERE a.answers ->> q.n::text = q.answer::text) AS topic_correct,
		       CASE practice_paper_label(a.paper_id) WHEN 'official_uneb' THEN 'authentic_national' WHEN 'school' THEN 'school_exam' ELSE 'maple_practice' END
		FROM (SELECT DISTINCT ON (paper_id) * FROM practice_attempts
		      WHERE user_id = $1 AND (completed OR mode = 'practice') ORDER BY paper_id, id) a
		JOIN practice_papers p ON p.id = a.paper_id
		JOIN practice_questions q ON q.paper_id = a.paper_id
		JOIN curriculum_topic t ON t.id = ANY($2) AND t.id = q.topic_id
		WHERE a.answered = 0 OR a.answers <> '{}'
		GROUP BY a.id, a.paper_id, a.correct, a.total, a.completed, a.created_at, t.id
		ORDER BY a.created_at DESC, a.id DESC
		LIMIT $3`, learner, topics, maxEvidence)
	if err != nil {
		return nil, fmt.Errorf("learner past papers: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (PastPaperPayload, error) {
		var paper, topic int64
		var correct, total, topicTotal, topicCorrect int
		var completed bool
		var source string
		var at time.Time
		if err := row.Scan(&paper, &topic, &correct, &total, &completed, &at, &topicTotal, &topicCorrect, &source); err != nil {
			return PastPaperPayload{}, fmt.Errorf("learner past paper: %w", err)
		}
		sk := byTopic[topic]
		obtained, max := float64(topicCorrect), float64(topicTotal)
		return PastPaperPayload{
			PaperID:            strconv.FormatInt(paper, 10),
			LearnerID:          learnerKey,
			SkillID:            sk.SkillID,
			SubjectKey:         sk.SubjectKey,
			TopicID:            sk.TopicID,
			MarksObtained:      float64(correct),
			MaxMarks:           float64(total),
			TopicMarksObtained: &obtained,
			TopicMaxMarks:      &max,
			IsFullPaper:        true,
			PaperSource:        source,
			Revision:           1,
			IsRequired:         true,
			ValidlyMarked:      completed,
			Completed:          completed,
			CompletedAt:        rfc3339(&at),
		}, nil
	})
}

func rfc3339(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.UTC().Format(time.RFC3339)
}
