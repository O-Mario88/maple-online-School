package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The skill tree (My Plan › My Skill Tree & Progress) shows a branch topic's learning outcomes as its key skills,
// each coloured by the CBC level a teacher last recorded. A level only exists as a teacher's assessment of an
// Activity of Integration, so for each branch with a level the seed stores one marked Activity of Integration on its
// topic: the learner's assessed attempt and one competency_evidence row per assessed outcome. Outcomes are Maple's
// own wording, never NCDC's.

type skillTreeOutcome struct {
	text  string
	level string // "" until a teacher records one
}

type skillTreeTopic struct {
	subject, topic string
	outcomes       []skillTreeOutcome
}

func (t skillTreeTopic) assessed() bool {
	for _, o := range t.outcomes {
		if o.level != "" {
			return true
		}
	}
	return false
}

var cbcLevels = map[string]bool{"demonstrating": true, "developing": true, "further_practice": true}

// skillTreeFromExport reads the branch topics that have outcomes from the learner sample's progressMap.
func skillTreeFromExport(learner json.RawMessage) ([]skillTreeTopic, error) {
	var page struct {
		ProgressMap struct {
			Subjects []struct {
				Name string `json:"name"`
				Tree struct {
					Topics []struct {
						Name   string `json:"name"`
						Leaves []struct {
							Name  string `json:"name"`
							Level string `json:"level"`
						} `json:"leaves"`
					} `json:"topics"`
				} `json:"tree"`
			} `json:"subjects"`
		} `json:"progressMap"`
	}
	if err := json.Unmarshal(learner, &page); err != nil {
		return nil, fmt.Errorf("read the skill tree sample: %w", err)
	}
	out := []skillTreeTopic{}
	for _, s := range page.ProgressMap.Subjects {
		for _, t := range s.Tree.Topics {
			if len(t.Leaves) == 0 {
				continue
			}
			topic := skillTreeTopic{subject: s.Name, topic: t.Name}
			for _, l := range t.Leaves {
				if l.Level != "" && !cbcLevels[l.Level] {
					return nil, fmt.Errorf("%s › %s: %q is not a CBC level", s.Name, l.Name, l.Level)
				}
				topic.outcomes = append(topic.outcomes, skillTreeOutcome{text: l.Name, level: l.Level})
			}
			out = append(out, topic)
		}
	}
	return out, nil
}

// seedSkillTree stores the sample's outcomes on the learner's topics and their recorded levels. It returns how many
// outcomes it stored.
func seedSkillTree(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, learnerEmail string, now time.Time) (int, error) {
	topics, err := skillTreeFromExport(pages.Pages["learner"])
	if err != nil {
		return 0, err
	}
	stored := 0
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var learner int64
		if err := tx.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, learnerEmail).Scan(&learner); err != nil {
			return fmt.Errorf("the design learner %s: %w", learnerEmail, err)
		}
		for i, t := range topics {
			n, err := storeSkillTreeTopic(ctx, tx, learner, t, now.AddDate(0, 0, -3*(len(topics)-i)))
			if err != nil {
				return fmt.Errorf("%s › %s: %w", t.subject, t.topic, err)
			}
			stored += n
		}
		return nil
	})
	return stored, err
}

// skillTreeClass is the learner's class in a subject (its level, subject and teacher), the topic and the curriculum
// version its outcomes belong to.
type skillTreeClass struct{ level, subject, teacher, version, topic int64 }

func findSkillTreeTopic(ctx context.Context, tx pgx.Tx, learner int64, t skillTreeTopic) (skillTreeClass, error) {
	var k skillTreeClass
	if err := tx.QueryRow(ctx, `
		SELECT c.class_level_id, isub.subject_id, COALESCE(c.teacher_id, 0)
		FROM classes_classenrollment e
		JOIN classes_class c ON c.id = e.enrolled_class_id
		JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		JOIN curriculum_subject s ON s.id = isub.subject_id
		WHERE e.student_id = $1 AND e.status = 'active' AND s.name = $2
		ORDER BY c.id LIMIT 1`, learner, t.subject).Scan(&k.level, &k.subject, &k.teacher); err != nil {
		return k, fmt.Errorf("the learner's %s class: %w", t.subject, err)
	}
	if err := tx.QueryRow(ctx, `SELECT id FROM curriculum_topic WHERE subject_id = $1 AND class_level_id = $2 AND name = $3 ORDER BY id LIMIT 1`,
		k.subject, k.level, t.topic).Scan(&k.topic); err != nil {
		return k, fmt.Errorf("the topic: %w", err)
	}
	// The version the learner's progress page measures the level against (subjects.ProgressVersion).
	if err := tx.QueryRow(ctx, `
		SELECT cv.id FROM curriculum_classlevel cl
		JOIN curriculum_curriculumversion cv ON cv.education_level_id = cl.level_id AND cv.status IN ('approved', 'active')
		WHERE cl.id = $1 ORDER BY (cv.status = 'active') DESC, cv.id DESC LIMIT 1`, k.level).Scan(&k.version); err != nil {
		return k, fmt.Errorf("the level's curriculum version: %w", err)
	}
	return k, nil
}

func storeSkillTreeTopic(ctx context.Context, tx pgx.Tx, learner int64, t skillTreeTopic, at time.Time) (int, error) {
	k, err := findSkillTreeTopic(ctx, tx, learner, t)
	if err != nil {
		return 0, err
	}
	ids := make([]int64, len(t.outcomes))
	for i, o := range t.outcomes {
		err := tx.QueryRow(ctx, `SELECT id FROM curriculum_topiccompetency WHERE topic_id = $1 AND curriculum_version_id = $2 AND description = $3`,
			k.topic, k.version, o.text).Scan(&ids[i])
		if errors.Is(err, pgx.ErrNoRows) {
			err = tx.QueryRow(ctx, `INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id, position) VALUES ($1, $2, $3, $4) RETURNING id`,
				o.text, k.version, k.topic, i+1).Scan(&ids[i])
		}
		if err != nil {
			return 0, fmt.Errorf("the outcome %q: %w", o.text, err)
		}
	}
	if !t.assessed() {
		return len(ids), nil
	}
	if k.teacher == 0 {
		return 0, errors.New("the class has no teacher to record the levels")
	}
	assessment, err := storeMarkedIntegration(ctx, tx, learner, k, t, ids, at)
	if err != nil {
		return 0, err
	}
	for i, o := range t.outcomes {
		if o.level == "" {
			continue
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, verified_by, recorded_at)
			VALUES ($1, $2, $3, 'activity_of_integration', $4, $5, $6)`, learner, ids[i], o.level, assessment, k.teacher, at); err != nil {
			return 0, fmt.Errorf("the level of %q: %w", o.text, err)
		}
	}
	return len(ids), nil
}

// storeMarkedIntegration stores a published Activity of Integration on the topic, covering its outcomes, with the
// learner's attempt handed in and assessed by the class teacher. It returns the assessment's id.
func storeMarkedIntegration(ctx context.Context, tx pgx.Tx, learner int64, k skillTreeClass, t skillTreeTopic, outcomes []int64, at time.Time) (int64, error) {
	title := t.topic + ": Activity of Integration"
	var rubric, activity, attempt, assessment int64
	if err := tx.QueryRow(ctx, `INSERT INTO assessment_rubrics (title, objective, origin) VALUES ($1, $2, 'maple_formative') RETURNING id`,
		title, "Apply "+t.topic+" to a real situation.").Scan(&rubric); err != nil {
		return 0, fmt.Errorf("the rubric: %w", err)
	}
	if err := tx.QueryRow(ctx, `
		INSERT INTO learning_activities (kind, title, framing, curriculum_version_id, class_level_id, subject_id, scenario,
		                                 rubric_id, origin, status, published_at, created_by)
		VALUES ('integration', $1, $2, $3, $4, $5, $6, $7, 'maple', 'published', $8, $9) RETURNING id`,
		title, "Use "+t.topic+" to solve a problem from daily life.", k.version, k.level, k.subject,
		"Work through a short problem from daily life that needs "+t.topic+", and explain each step.", rubric, at.AddDate(0, 0, -7), k.teacher).Scan(&activity); err != nil {
		return 0, fmt.Errorf("the activity: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO learning_activity_topics (activity_id, topic_id) VALUES ($1, $2)`, activity, k.topic); err != nil {
		return 0, fmt.Errorf("the activity's topic: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO learning_activity_competencies (activity_id, competency_id) SELECT $1, unnest($2::bigint[])`, activity, outcomes); err != nil {
		return 0, fmt.Errorf("the activity's outcomes: %w", err)
	}
	if err := tx.QueryRow(ctx, `
		INSERT INTO activity_attempts (activity_id, learner_id, status, started_at, saved_at, submitted_at)
		VALUES ($1, $2, 'assessed', $3, $4, $4) RETURNING id`, activity, learner, at.AddDate(0, 0, -2), at.AddDate(0, 0, -1)).Scan(&attempt); err != nil {
		return 0, fmt.Errorf("the attempt: %w", err)
	}
	if err := tx.QueryRow(ctx, `
		INSERT INTO activity_assessments (attempt_id, assessor_id, outcome, feedback, assessed_at)
		VALUES ($1, $2, 'assessed', $3, $4) RETURNING id`, attempt, k.teacher,
		"Good work. Look at the outcomes still developing and practise them again.", at).Scan(&assessment); err != nil {
		return 0, fmt.Errorf("the assessment: %w", err)
	}
	return assessment, nil
}
