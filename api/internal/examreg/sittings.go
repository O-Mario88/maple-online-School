package examreg

// The sittings a centre takes candidates for: the examinations of its level, in the years Maple keeps the board's
// requirements for.

import (
	"context"
	"fmt"
	"strconv"

	"github.com/jackc/pgx/v5"
)

// externalCategory is the board's word for the candidates a centre takes from outside its own classes.
const externalCategory = "private"

type centreExam struct {
	Code  string `json:"code"`
	Name  string `json:"name"`
	Board string `json:"board"`
	// Years are the sittings Maple keeps the board's requirements for.
	Years []int `json:"years"`
}

func centreExams(ctx context.Context, tx pgx.Tx, school int64) ([]centreExam, error) {
	rows, err := tx.Query(ctx, `SELECT t.code, t.name, t.board,
		       COALESCE(array_agg(q.exam_year::int ORDER BY q.exam_year) FILTER (WHERE q.id IS NOT NULL), '{}')
		FROM network_exam_centres c JOIN national_exam_types t ON t.code = ANY(c.exams)
		LEFT JOIN national_exam_requirements q ON q.exam_code = t.code AND q.active AND q.candidate_category = $2
		WHERE c.school_id = $1 GROUP BY t.code, t.name, t.board ORDER BY min(t.sort)`, school, externalCategory)
	if err != nil {
		return nil, fmt.Errorf("its examinations: %w", err)
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[centreExam])
	if err != nil {
		return nil, fmt.Errorf("its examinations: %w", err)
	}
	return nonNil(list), nil
}

// chooseSitting settles the sitting to show: the one asked for, or the first with a year Maple keeps requirements for.
func chooseSitting(exams []centreExam, exam string, year int) (string, int) {
	for _, e := range exams {
		if (exam != "" && e.Code != exam) || (exam == "" && len(e.Years) == 0) {
			continue
		}
		if len(e.Years) == 0 {
			return e.Code, 0
		}
		for _, y := range e.Years {
			if y == year {
				return e.Code, y
			}
		}
		return e.Code, e.Years[len(e.Years)-1]
	}
	if exam == "" && len(exams) > 0 {
		return exams[0].Code, 0
	}
	return "", 0
}

// grouped writes a count with its thousands apart.
func grouped(n int) string {
	text := strconv.Itoa(n)
	for i := len(text) - 3; i > 0; i -= 3 {
		text = text[:i] + "," + text[i:]
	}
	return text
}
