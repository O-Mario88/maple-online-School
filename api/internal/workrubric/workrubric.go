// Package workrubric reads the rubric a teacher wrote for an assignment (assessment_rubric_lines), with the marks each
// criterion carries. The marking queue, the learner's workspace and their feedback all read it from here, so they
// never disagree on what the work is marked against.
package workrubric

import (
	"context"
	"fmt"
	"math"
	"sort"

	"github.com/jackc/pgx/v5"
)

// Label is what the learner's workspace calls the rubric.
const Label = "Assignment rubric"

// unsetMarks is what the marking queue marks out of when the work carries no marks of its own.
const unsetMarks = 100

// Line is one criterion. Outcome is the learning outcome a mark on it speaks for, nil where it speaks for none.
type Line struct {
	Key         string `json:"key"` // c1 for the first criterion; the marks given are kept by it
	Name        string `json:"name"`
	Description string `json:"description"`
	MaxMarks    int    `json:"max_marks"`
	Levels      int    `json:"levels"`
	Outcome     *int64 `json:"outcome_id"`
	OutcomeText string `json:"outcome"` // what that outcome says, "" where there is none
}

type db interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// Of is the assignment's rubric in the teacher's order, empty for work with none.
func Of(ctx context.Context, q db, assessment int64) ([]Line, error) {
	rows, err := q.Query(ctx, `
		SELECT l.name, l.description, l.weight::float8, l.levels::int, l.competency_id, COALESCE(o.description, ''), a.max_score::float8
		FROM assessment_rubric_lines l JOIN assessments_assessment a ON a.id = l.assessment_id
		LEFT JOIN curriculum_topiccompetency o ON o.id = l.competency_id
		WHERE l.assessment_id = $1 ORDER BY l.position`, assessment)
	if err != nil {
		return nil, fmt.Errorf("read the rubric: %w", err)
	}
	defer rows.Close()
	lines, weights, total := []Line{}, []float64{}, 0.0
	for rows.Next() {
		l, weight := Line{Key: fmt.Sprintf("c%d", len(lines)+1)}, 0.0
		if err := rows.Scan(&l.Name, &l.Description, &weight, &l.Levels, &l.Outcome, &l.OutcomeText, &total); err != nil {
			return nil, fmt.Errorf("read the rubric: %w", err)
		}
		lines, weights = append(lines, l), append(weights, weight)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read the rubric: %w", err)
	}
	whole := int(math.Round(total))
	if whole <= 0 {
		whole = unsetMarks
	}
	for i, marks := range shares(whole, weights) {
		lines[i].MaxMarks = marks
	}
	return lines, nil
}

// shares gives each criterion its whole marks by weight. The marks rounding leaves go one each to the criteria that
// lost the largest part of a mark, so they always add up to the total.
func shares(total int, weights []float64) []int {
	out, all := make([]int, len(weights)), 0.0
	for _, w := range weights {
		all += w
	}
	if all <= 0 {
		return out
	}
	lost, order, left := make([]float64, len(weights)), make([]int, len(weights)), total
	for i, w := range weights {
		exact := float64(total) * w / all
		out[i] = int(math.Floor(exact + 1e-9))
		lost[i], order[i] = exact-float64(out[i]), i
		left -= out[i]
	}
	sort.SliceStable(order, func(a, b int) bool { return lost[order[a]] > lost[order[b]]+1e-9 })
	for _, i := range order[:left] {
		out[i]++
	}
	return out
}

// Given says whether marks were given under a teacher's own rubric rather than one of Maple's.
func Given[N int | float64](scores map[string]N) bool {
	_, ok := scores["c1"]
	return ok
}

// Fits says whether marks fit the rubric: every criterion marked, none above what it carries, and the total their sum.
func Fits(lines []Line, scores map[string]int, total int) bool {
	if len(scores) != len(lines) {
		return false
	}
	sum := 0
	for _, l := range lines {
		marks, ok := scores[l.Key]
		if !ok || marks < 0 || marks > l.MaxMarks {
			return false
		}
		sum += marks
	}
	return sum == total
}
