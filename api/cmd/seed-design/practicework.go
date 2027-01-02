package main

// The activities and exercises in the design learner's subjects (mock learner.subjectPractice). The Assignments page
// counts what is stored, so the seeder stores that many: Maple's own published Activities of Integration and
// exercises, on the topic the card names, which the learner can open and do. A second run adds only what is missing.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	questionsPerExercise = 5
	// Newest first in the bank's order, all within the last days, after the skill tree's activities.
	practicePublishedApart = 15 * time.Minute
)

type practiceTarget struct {
	Name       string `json:"name"`
	Level      string `json:"level"`
	Topic      string `json:"topic"`
	Activities int    `json:"activities"`
	Exercises  int    `json:"exercises"`
}

type practiceActivity struct {
	title, scenario, output, assesses string
	tasks                             []string
}

type practiceQuestion struct {
	kind, prompt, unit, explanation string
	options                         []string
	answer                          int
	number                          float64
}

type practiceExercise struct {
	title, difficulty string
	questions         []practiceQuestion
}

type practiceWork struct {
	outcomes   []string
	activities []practiceActivity
	exercises  []practiceExercise
}

// practiceFor writes a subject's activities (every idea in every place) and as many exercises as its card counts.
func practiceFor(t practiceTarget) (practiceWork, error) {
	bank, ok := practiceBanks[t.Name]
	if !ok {
		return practiceWork{}, fmt.Errorf("no practice is written for %s", t.Name)
	}
	out := practiceWork{outcomes: bank.outcomes}
	for _, place := range practicePlaces {
		for _, idea := range bank.ideas {
			out.activities = append(out.activities, practiceActivity{title: fmt.Sprintf(idea.title, place), scenario: fmt.Sprintf(idea.scenario, place),
				tasks: idea.tasks, output: idea.output, assesses: idea.assesses})
		}
	}
	if len(out.activities) < t.Activities {
		return practiceWork{}, fmt.Errorf("%s counts %d activities but %d are written", t.Name, t.Activities, len(out.activities))
	}
	difficulties := []string{"foundation", "standard", "advanced"}
	for set := range t.Exercises {
		e := practiceExercise{title: fmt.Sprintf("%s: practice %d", t.Topic, set+1), difficulty: difficulties[set*len(difficulties)/t.Exercises]}
		if len(bank.questions) == 0 {
			e.questions = quadraticQuestions(set)
		} else {
			e.questions = pickQuestions(bank.questions, set)
		}
		out.exercises = append(out.exercises, e)
	}
	return out, nil
}

// pickQuestions takes an exercise's questions from the bank: each set starts one further on, and each time round the
// bank steps by a different amount, so no two exercises ask the same five.
func pickQuestions(bank []choiceQuestion, set int) []practiceQuestion {
	strides := []int{1, 5, 7}
	stride := strides[(set/len(bank))%len(strides)]
	out := make([]practiceQuestion, questionsPerExercise)
	for i := range out {
		q := bank[(set+i*stride)%len(bank)]
		at := (set + i) % len(q.options)
		out[i] = practiceQuestion{kind: "multiple_choice", prompt: q.prompt, options: placeAnswer(q.options, at), answer: at, explanation: q.explanation}
	}
	return out
}

// practicePlace is the learner's class subject the work is stored on.
type practicePlace struct{ level, subject, topic, version, teacher int64 }

// seedSubjectPractice stores each subject's activities and exercises, and returns how many the subjects now hold.
func seedSubjectPractice(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, learnerEmail string, now time.Time) (int, error) {
	var learner struct {
		Subjects []practiceTarget `json:"subjectPractice"`
	}
	if err := json.Unmarshal(pages.Pages["learner"], &learner); err != nil {
		return 0, fmt.Errorf("the sample subject practice: %w", err)
	}
	if len(learner.Subjects) == 0 {
		return 0, errors.New("the export has no subject practice")
	}
	total := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, target := range learner.Subjects {
			work, err := practiceFor(target)
			if err != nil {
				return err
			}
			place, err := findPracticePlace(ctx, tx, learnerEmail, target)
			if err != nil {
				return fmt.Errorf("%s: %w", target.Name, err)
			}
			if err := topUpPractice(ctx, tx, place, target, work, now); err != nil {
				return fmt.Errorf("%s: %w", target.Name, err)
			}
			total += target.Activities + target.Exercises
		}
		return nil
	})
	return total, err
}

// findPracticePlace finds the learner's class subject, adding the sample's topic to it when it has none by that name.
func findPracticePlace(ctx context.Context, tx pgx.Tx, learnerEmail string, t practiceTarget) (practicePlace, error) {
	var p practicePlace
	if err := tx.QueryRow(ctx, `
		SELECT l.id, sj.id, c.teacher_id,
		       COALESCE((SELECT cv.id FROM curriculum_curriculumversion cv WHERE cv.education_level_id = l.level_id AND cv.status IN ('approved', 'active')
		                 ORDER BY (cv.status = 'active') DESC, cv.id DESC LIMIT 1), 0)
		FROM accounts_user u
		JOIN classes_classenrollment e ON e.student_id = u.id AND e.status = 'active'
		JOIN classes_class c ON c.id = e.enrolled_class_id
		JOIN curriculum_classlevel l ON l.id = c.class_level_id
		JOIN institutions_institutionsubject isub ON isub.id = c.institution_subject_id
		JOIN curriculum_subject sj ON sj.id = isub.subject_id
		WHERE u.email = $1 AND l.name = $2 AND sj.name = $3
		ORDER BY c.id LIMIT 1`, learnerEmail, t.Level, t.Name).Scan(&p.level, &p.subject, &p.teacher, &p.version); err != nil {
		return p, fmt.Errorf("the learner's %s class: %w", t.Level, err)
	}
	if p.version == 0 {
		return p, fmt.Errorf("%s has no curriculum version", t.Level)
	}
	var err error
	p.topic, err = sampleTopic(ctx, tx, p.level, p.subject, t.Topic)
	return p, err
}

func topUpPractice(ctx context.Context, tx pgx.Tx, p practicePlace, t practiceTarget, work practiceWork, now time.Time) error {
	missing := func(table string, want int) (int, error) {
		var have int
		err := tx.QueryRow(ctx, `SELECT count(*) FROM `+pgx.Identifier{table}.Sanitize()+` WHERE class_level_id = $1 AND subject_id = $2 AND status = 'published' AND origin = 'maple'`,
			p.level, p.subject).Scan(&have)
		return want - have, err
	}
	for i, words := range work.outcomes {
		if _, err := practiceOutcome(ctx, tx, p, words, i+1); err != nil {
			return fmt.Errorf("the outcome %q: %w", words, err)
		}
	}
	activities, err := missing("learning_activities", t.Activities)
	if err != nil {
		return fmt.Errorf("count the activities: %w", err)
	}
	for _, a := range work.activities {
		if err := assessPracticeOutcome(ctx, tx, p, a); err != nil {
			return fmt.Errorf("the activity %q: %w", a.title, err)
		}
	}
	for i, a := range work.activities {
		if activities <= 0 {
			break
		}
		added, err := storePracticeActivity(ctx, tx, p, a, now.Add(-time.Duration(i)*practicePublishedApart))
		if err != nil {
			return fmt.Errorf("the activity %q: %w", a.title, err)
		}
		if added {
			activities--
		}
	}
	exercises, err := missing("exercises", t.Exercises)
	if err != nil {
		return fmt.Errorf("count the exercises: %w", err)
	}
	for i, e := range work.exercises {
		if exercises <= 0 {
			break
		}
		added, err := storePracticeExercise(ctx, tx, p, e, now.Add(-time.Duration(i)*practicePublishedApart))
		if err != nil {
			return fmt.Errorf("the exercise %q: %w", e.title, err)
		}
		if added {
			exercises--
		}
	}
	return nil
}

func practiceStored(ctx context.Context, tx pgx.Tx, table string, p practicePlace, title string) (bool, error) {
	var stored bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM `+pgx.Identifier{table}.Sanitize()+` WHERE class_level_id = $1 AND subject_id = $2 AND title = $3)`,
		p.level, p.subject, title).Scan(&stored)
	return stored, err
}

func storePracticeActivity(ctx context.Context, tx pgx.Tx, p practicePlace, a practiceActivity, at time.Time) (bool, error) {
	if stored, err := practiceStored(ctx, tx, "learning_activities", p, a.title); err != nil || stored {
		return false, err
	}
	var rubric, activity int64
	if err := tx.QueryRow(ctx, `INSERT INTO assessment_rubrics (title, objective, origin) VALUES ($1, 'Use what you have learnt in a real situation.', 'maple_formative') RETURNING id`,
		a.title).Scan(&rubric); err != nil {
		return false, fmt.Errorf("the rubric: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO assessment_rubric_criteria (rubric_id, position, name, descriptor_further_practice, descriptor_developing, descriptor_demonstrating) VALUES
		($1, 1, 'Understanding the situation', 'The task is only partly answered.', 'The main points are answered.', 'Every part of the task is answered with reasons.'),
		($1, 2, 'Using the topic', 'The ideas of the topic are missing or mistaken.', 'The right ideas are used with some mistakes.', 'The right ideas are used correctly throughout.'),
		($1, 3, 'Explaining clearly', 'The work is hard to follow.', 'Most steps can be followed.', 'Each step is clear and well set out.')`, rubric); err != nil {
		return false, fmt.Errorf("the rubric's criteria: %w", err)
	}
	if err := tx.QueryRow(ctx, `
		INSERT INTO learning_activities (kind, title, framing, curriculum_version_id, class_level_id, subject_id, scenario, tasks, expected_output,
		                                 minutes, rubric_id, origin, status, published_at, created_by)
		VALUES ('integration', $1, 'Use what you have learnt to solve a real problem.', $2, $3, $4, $5, $6, $7, 60, $8, 'maple', 'published', $9, $10) RETURNING id`,
		a.title, p.version, p.level, p.subject, a.scenario, a.tasks, a.output, rubric, at, p.teacher).Scan(&activity); err != nil {
		return false, fmt.Errorf("the activity: %w", err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO learning_activity_topics (activity_id, topic_id) VALUES ($1, $2)`, activity, p.topic); err != nil {
		return false, fmt.Errorf("the activity's topic: %w", err)
	}
	return true, assessPracticeOutcome(ctx, tx, p, a)
}

// assessPracticeOutcome ties an activity already stored to the outcome it is marked on, and its criterion on using the
// topic to the same one, so a teacher's level on it is kept as evidence. An activity not stored yet is left alone.
func assessPracticeOutcome(ctx context.Context, tx pgx.Tx, p practicePlace, a practiceActivity) error {
	var activity, rubric int64
	err := tx.QueryRow(ctx, `SELECT id, rubric_id FROM learning_activities
		WHERE class_level_id = $1 AND subject_id = $2 AND title = $3 AND origin = 'maple' AND created_by = $4`, p.level, p.subject, a.title, p.teacher).Scan(&activity, &rubric)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	outcome, err := practiceOutcome(ctx, tx, p, a.assesses, 1)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO learning_activity_competencies (activity_id, competency_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, activity, outcome); err != nil {
		return fmt.Errorf("the activity's outcome: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE assessment_rubric_criteria SET competency_id = $2 WHERE rubric_id = $1 AND name = 'Using the topic' AND competency_id IS NULL`, rubric, outcome); err != nil {
		return fmt.Errorf("the criterion's outcome: %w", err)
	}
	return nil
}

// practiceOutcome finds the topic's outcome that opens with these words. A topic of the sample's own has none, and is
// given it in this place of its list; a syllabus's topic is never added to.
func practiceOutcome(ctx context.Context, tx pgx.Tx, p practicePlace, words string, position int) (int64, error) {
	var id int64
	err := tx.QueryRow(ctx, `SELECT id FROM curriculum_topiccompetency WHERE topic_id = $1 AND starts_with(description, $2) ORDER BY position, id LIMIT 1`, p.topic, words).Scan(&id)
	if err == nil || !errors.Is(err, pgx.ErrNoRows) {
		return id, err
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO curriculum_topiccompetency (description, curriculum_version_id, topic_id, position)
		SELECT $2::text, $3::bigint, t.id, $4::int FROM curriculum_topic t WHERE t.id = $1 AND t.version_id IS NULL AND coalesce(t.code, '') = '' RETURNING id`, p.topic, words, p.version, position).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("the syllabus's topic has no outcome that opens %q: align the sample", words)
	}
	return id, err
}

func storePracticeExercise(ctx context.Context, tx pgx.Tx, p practicePlace, e practiceExercise, at time.Time) (bool, error) {
	if stored, err := practiceStored(ctx, tx, "exercises", p, e.title); err != nil || stored {
		return false, err
	}
	var exercise int64
	if err := tx.QueryRow(ctx, `
		INSERT INTO exercises (title, instructions, curriculum_version_id, class_level_id, subject_id, topic_id, difficulty, origin, status, published_at, created_by)
		VALUES ($1, 'Answer every question, then check your work.', $2, $3, $4, $5, $6, 'maple', 'published', $7, $8) RETURNING id`,
		e.title, p.version, p.level, p.subject, p.topic, e.difficulty, at, p.teacher).Scan(&exercise); err != nil {
		return false, err
	}
	for i, q := range e.questions {
		var answer, number any
		options := q.options
		if q.kind == "multiple_choice" {
			answer = q.answer
		} else {
			number, options = q.number, []string{}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO exercise_questions (exercise_id, position, type, prompt, options, answer, number, unit, explanation) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
			exercise, i+1, q.kind, q.prompt, options, answer, number, q.unit, q.explanation); err != nil {
			return false, fmt.Errorf("question %d: %w", i+1, err)
		}
	}
	return true, nil
}
