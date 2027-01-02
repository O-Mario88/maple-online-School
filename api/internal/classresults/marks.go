package classresults

import (
	"context"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentfeedback"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

// marked is a piece of work's questions or criteria, and what each learner who was marked got on them.
type marked struct {
	parts   []part
	results []result
	rubric  bool
}

// marks is what the learners got on the work. They are those it is counted for: a teacher's other classes may hold more
// of the learners who did it, taught another subject, and those marks are not the teacher's to read.
func (h *Handler) marks(ctx context.Context, in scopeOf, people []Person) (marked, error) {
	learners := make([]int64, 0, len(people))
	for _, p := range people {
		learners = append(learners, p.ID)
	}
	kind, number, _ := strings.Cut(in.key, "-")
	id, err := strconv.ParseInt(number, 10, 64)
	if err != nil {
		return marked{}, fmt.Errorf("the work's key %q: %w", in.key, err)
	}
	switch kind {
	case "activity":
		return h.activityMarks(ctx, learners, id)
	case "exercise":
		return h.exerciseMarks(ctx, learners, id)
	default:
		return h.workMarks(ctx, learners, id)
	}
}

// workMarks is an assignment's marks: a past paper's by question, any other work's by the rubric it was marked with.
func (h *Handler) workMarks(ctx context.Context, learners []int64, id int64) (marked, error) {
	rows, err := h.pool.Query(ctx, `SELECT b.student_id, r.score::float8, a.max_score::float8, r.rubric_scores
		FROM assessments_submission b JOIN assessments_assessment a ON a.id = b.assessment_id AND a.max_score > 0 JOIN grading_graderecord r ON r.submission_id = b.id
		WHERE b.assessment_id = $2 AND b.student_id = ANY($1) ORDER BY b.student_id`, learners, id)
	if err != nil {
		return marked{}, fmt.Errorf("the work's marks: %w", err)
	}
	var out marked
	most := 0.0
	out.results, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (result, error) {
		r, score := result{}, 0.0
		err := row.Scan(&r.Learner, &score, &most, &r.Marks)
		if most > 0 {
			percent := score * 100 / most
			r.Percent = &percent
		}
		return r, err
	})
	if err != nil {
		return marked{}, fmt.Errorf("the work's marks: %w", err)
	}
	if out.parts, err = h.paperQuestions(ctx, id); err != nil || len(out.parts) > 0 {
		return out, err
	}
	return h.underRubric(ctx, id, most, out.results)
}

// underRubric reads each learner's marks under the rubric they were given by: the teacher's own, or one of Maple's.
func (h *Handler) underRubric(ctx context.Context, work int64, most float64, results []result) (marked, error) {
	out := marked{rubric: true, results: make([]result, 0, len(results))}
	lines, err := workrubric.Of(ctx, h.pool, work)
	if err != nil {
		return out, err
	}
	about := make(map[string]workrubric.Line, len(lines))
	for _, l := range lines {
		about[l.Key] = l
	}
	seen := map[string]bool{}
	for _, r := range results {
		kept := map[string]float64{}
		for _, c := range assignmentfeedback.CriteriaOf(r.Marks, most, lines) {
			if _, was := r.Marks[c.Key]; !was || c.Max <= 0 {
				continue
			}
			kept[c.Key] = c.Score
			if !seen[c.Key] {
				seen[c.Key] = true
				out.parts = append(out.parts, part{Key: c.Key, Name: c.Label, Detail: about[c.Key].Description, Outcome: about[c.Key].OutcomeText, OutcomeID: about[c.Key].Outcome, Max: c.Max})
			}
		}
		out.results = append(out.results, result{Learner: r.Learner, Percent: r.Percent, Marks: kept})
	}
	return out, nil
}

// paperQuestions is a set paper's questions with their answer or marking guide, none for other work.
func (h *Handler) paperQuestions(ctx context.Context, work int64) ([]part, error) {
	rows, err := h.pool.Query(ctx, `SELECT 'q' || q.n, q.text,
		       CASE q.kind WHEN 'choice' THEN COALESCE(q.options[q.answer + 1], '')
		           ELSE COALESCE((SELECT string_agg((g.line ->> 'says') || ' (' || (g.line ->> 'marks') || ')', E'\n' ORDER BY g.n)
		                          FROM jsonb_array_elements(q.guide) WITH ORDINALITY g(line, n)), '') END,
		       COALESCE(t.name, ''), '', t.id, NULL::bigint, q.marks::float8
		FROM assessments_assessment a JOIN practice_questions q ON q.paper_id = a.practice_paper_id LEFT JOIN curriculum_topic t ON t.id = q.topic_id
		WHERE a.id = $1 ORDER BY q.n`, work)
	return parts(rows, err)
}

// parts collects a query's questions: key, name, detail, topic, outcome, their ids and marks.
func parts(rows pgx.Rows, err error) ([]part, error) {
	if err != nil {
		return nil, fmt.Errorf("the questions of the work: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (part, error) {
		var p part
		err := row.Scan(&p.Key, &p.Name, &p.Detail, &p.Topic, &p.Outcome, &p.TopicID, &p.OutcomeID, &p.Max)
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("the questions of the work: %w", err)
	}
	return out, nil
}

// activityMarks is an activity's or a project's marks by its rubric. A criterion judged by a level alone counts as
// shown where the learner demonstrated it, and adds nothing to their percentage.
func (h *Handler) activityMarks(ctx context.Context, learners []int64, id int64) (marked, error) {
	out := marked{rubric: true}
	var err error
	if out.parts, err = parts(h.pool.Query(ctx, `SELECT c.id::text, c.name, c.evidence, COALESCE(t.name, ''), COALESCE(o.description, ''), t.id, o.id, COALESCE(NULLIF(c.max_marks, 0), 1)::float8
		FROM learning_activities a JOIN assessment_rubric_criteria c ON c.rubric_id = a.rubric_id
		LEFT JOIN curriculum_topiccompetency o ON o.id = c.competency_id LEFT JOIN curriculum_topic t ON t.id = o.topic_id
		WHERE a.id = $1 ORDER BY c.position, c.id`, id)); err != nil {
		return out, err
	}
	rows, err := h.pool.Query(ctx, `SELECT p.learner_id, k.criterion_id::text, k.level = 'demonstrating', k.marks::float8, COALESCE(r.max_marks, 0)::float8
		FROM activity_attempts p JOIN activity_assessments x ON x.attempt_id = p.id AND x.outcome = 'assessed' AND x.superseded_at IS NULL
		JOIN activity_assessment_criteria k ON k.assessment_id = x.id JOIN assessment_rubric_criteria r ON r.id = k.criterion_id
		WHERE p.activity_id = $2 AND p.learner_id = ANY($1) ORDER BY p.learner_id, r.position`, learners, id)
	if err != nil {
		return out, fmt.Errorf("the activity's marks: %w", err)
	}
	type criterion struct {
		Learner int64
		Key     string
		Shown   bool
		Marks   *float64
		Most    float64
	}
	given, err := pgx.CollectRows(rows, pgx.RowToStructByPos[criterion])
	if err != nil {
		return out, fmt.Errorf("the activity's marks: %w", err)
	}
	of, got, full := map[int64]map[string]float64{}, map[int64]float64{}, map[int64]float64{}
	for _, c := range given {
		if of[c.Learner] == nil {
			of[c.Learner] = map[string]float64{}
		}
		switch {
		case c.Marks != nil && c.Most > 0:
			of[c.Learner][c.Key] = *c.Marks
			got[c.Learner] += *c.Marks
			full[c.Learner] += c.Most
		case c.Shown:
			of[c.Learner][c.Key] = max(c.Most, 1)
		default:
			of[c.Learner][c.Key] = 0
		}
	}
	for _, learner := range slices.Sorted(maps.Keys(of)) {
		r := result{Learner: learner, Marks: of[learner]}
		if full[learner] > 0 {
			percent := got[learner] * 100 / full[learner]
			r.Percent = &percent
		}
		out.results = append(out.results, r)
	}
	return out, nil
}

// exerciseMarks is an exercise's marks by question, each learner's first try.
func (h *Handler) exerciseMarks(ctx context.Context, learners []int64, id int64) (marked, error) {
	var out marked
	var err error
	if out.parts, err = parts(h.pool.Query(ctx, `SELECT q.id::text, q.prompt,
		       CASE WHEN q.answer IS NOT NULL THEN COALESCE(q.options[q.answer + 1], '') ELSE COALESCE(NULLIF(q.model_answer, ''), array_to_string(q.accepted, ' / ')) END,
		       t.name, COALESCE(o.description, ''), t.id, o.id, q.marks::float8
		FROM exercises x JOIN exercise_questions q ON q.exercise_id = x.id JOIN curriculum_topic t ON t.id = x.topic_id
		LEFT JOIN curriculum_topiccompetency o ON o.id = COALESCE(q.outcome_id, x.outcome_id) WHERE x.id = $1 ORDER BY q.position, q.id`, id)); err != nil {
		return out, err
	}
	rows, err := h.pool.Query(ctx, `SELECT f.learner_id, (f.score * 100.0 / f.max_score)::float8, f.results FROM (`+firstTries+`) f
		WHERE f.exercise_id = $2 AND f.marked AND f.learner_id = ANY($1) ORDER BY f.learner_id`, learners, id)
	if err != nil {
		return out, fmt.Errorf("the exercise's marks: %w", err)
	}
	out.results, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (result, error) {
		r, percent := result{Marks: map[string]float64{}}, 0.0
		var answers []struct {
			Question int64   `json:"question"`
			Marks    float64 `json:"marks"`
		}
		err := row.Scan(&r.Learner, &percent, &answers)
		r.Percent = &percent
		for _, a := range answers {
			r.Marks[strconv.FormatInt(a.Question, 10)] = a.Marks
		}
		return r, err
	})
	if err != nil {
		return out, fmt.Errorf("the exercise's marks: %w", err)
	}
	return out, nil
}
