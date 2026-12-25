package mastery

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

// requiredOfEach is how many assignments, exercises and past papers a topic's mastery is judged on. Where fewer are
// published the engine says that evidence is still to come, and gives no percentage.
const requiredOfEach = 2

// published is the work there is for one learner on one topic, whether or not they have begun it.
type published struct {
	Assignments, Exercises, PastPapers int
}

// publishedWork counts the work on each topic that is published for the learner: assignments set for a class of theirs,
// Maple's and their schools' exercises, and past papers with a question on the topic. Work they have already done counts
// though it has since been put away.
func (h *Handler) publishedWork(ctx context.Context, learner int64, topics []int64) (map[int64]published, error) {
	rows, err := h.pool.Query(ctx, `
		WITH topics AS (SELECT t.id, t.name, s.name AS subject FROM curriculum_topic t
		                JOIN curriculum_subject s ON s.id = t.subject_id WHERE t.id = ANY($2)),
		mine AS (SELECT c.id, c.institution_id FROM classes_classenrollment e
		         JOIN classes_class c ON c.id = e.enrolled_class_id WHERE e.student_id = $1 AND e.status = 'active')
		SELECT t.id,
		  (SELECT count(*) FROM assessments_assessment a WHERE a.topic_id = t.id
		     AND (EXISTS (SELECT 1 FROM assessments_submission s WHERE s.assessment_id = a.id AND s.student_id = $1)
		          OR (a.is_published AND EXISTS (SELECT 1 FROM assessment_classes k WHERE k.assessment_id = a.id
		              AND (k.class_id IN (SELECT id FROM mine)
		                   OR k.space_id IN (SELECT space_id FROM class_space_learners WHERE student_id = $1)))))),
		  (SELECT count(*) FROM exercises x WHERE x.topic_id = t.id
		     AND NOT EXISTS (SELECT 1 FROM exercise_attempts b WHERE b.exercise_id = x.id AND b.learner_id = $1 AND b.diagnostic)
		     AND (EXISTS (SELECT 1 FROM exercise_attempts d WHERE d.exercise_id = x.id AND d.learner_id = $1)
		          OR (x.status = 'published' AND (x.origin = 'maple' OR x.institution_id IN (SELECT institution_id FROM mine))))),
		  (SELECT count(*) FROM practice_papers p WHERE lower(p.subject_name) = lower(t.subject)
		     AND EXISTS (SELECT 1 FROM practice_questions q WHERE q.paper_id = p.id AND lower(q.topic ->> 'title') = lower(t.name))
		     AND (p.published OR EXISTS (SELECT 1 FROM practice_attempts d WHERE d.paper_id = p.id AND d.user_id = $1)))
		FROM topics t`, learner, topics)
	if err != nil {
		return nil, fmt.Errorf("work published on the learner's topics: %w", err)
	}
	defer rows.Close()
	out := map[int64]published{}
	for rows.Next() {
		var topic int64
		var p published
		if err := rows.Scan(&topic, &p.Assignments, &p.Exercises, &p.PastPapers); err != nil {
			return nil, fmt.Errorf("work published on a topic: %w", err)
		}
		out[topic] = p
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("work published on the learner's topics: %w", err)
	}
	return out, nil
}

// learnerOutcomes is the latest level a teacher gave the learner on each learning outcome of the topics. The engine
// shows them beside its percentage and never turns them into one.
func (h *Handler) learnerOutcomes(ctx context.Context, learnerKey string, learner int64, topics []int64, byTopic map[int64]SkillPayload) ([]PracticalPayload, error) {
	rows, err := h.pool.Query(ctx, `
		SELECT DISTINCT ON (e.competency_id) e.id, e.competency_id, c.topic_id, e.source_kind, e.level, e.verified_by IS NOT NULL, e.recorded_at
		FROM competency_evidence e
		JOIN curriculum_topiccompetency c ON c.id = e.competency_id
		WHERE e.learner_id = $1 AND c.topic_id = ANY($2) AND e.superseded_at IS NULL
		ORDER BY e.competency_id, e.recorded_at DESC, e.id DESC`, learner, topics)
	if err != nil {
		return nil, fmt.Errorf("levels on the learner's outcomes: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (PracticalPayload, error) {
		var id, outcome, topic int64
		var kind, level string
		var verified bool
		var at time.Time
		if err := row.Scan(&id, &outcome, &topic, &kind, &level, &verified, &at); err != nil {
			return PracticalPayload{}, fmt.Errorf("level on an outcome: %w", err)
		}
		sk := byTopic[topic]
		return PracticalPayload{
			EvidenceID:      strconv.FormatInt(id, 10),
			LearnerID:       learnerKey,
			SkillID:         sk.SkillID,
			SubjectKey:      sk.SubjectKey,
			TopicID:         sk.TopicID,
			Kind:            kind,
			OutcomeID:       strconv.FormatInt(outcome, 10),
			Level:           level,
			TeacherVerified: verified,
			Demonstrated:    level == "demonstrating",
			AssessedAt:      rfc3339(&at),
		}, nil
	})
}
