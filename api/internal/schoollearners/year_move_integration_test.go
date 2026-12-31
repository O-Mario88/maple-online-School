package schoollearners

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

type yearEnd struct {
	world
	year, term, liam, stella, ruth int64
}

// newYearEnd is a school whose year 2026 has closed its one term, with three learners in S1: Liam (78), Stella (51)
// and Ruth, who has no mark.
func newYearEnd(t *testing.T) yearEnd {
	w := yearEnd{world: newWorld(t)}
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM grading_subjectgrade WHERE assigned_class_id IN (SELECT id FROM classes_class WHERE institution_id = $1)`, w.school); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})
	w.year = w.id(t, `INSERT INTO school_academic_years (institution_id, name, start_date, end_date, is_current) VALUES ($1, '2026', '2026-02-01', '2026-12-10', true) RETURNING id`, w.school)
	w.term = w.id(t, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id, academic_year_id, closed_at)
		VALUES ('Term 3', '2026-09-01', '2026-12-10', true, $1, $2, now()) RETURNING id`, w.school, w.year)
	w.liam, w.stella, w.ruth = w.learner(t, "Liam Okello", ""), w.learner(t, "Stella Among", ""), w.learner(t, "Ruth Apio", "")
	for _, l := range []int64{w.liam, w.stella, w.ruth} {
		w.Enrol(w.s1, l)
		w.Enrol(w.maths, l)
	}
	w.exec(t, `UPDATE classes_classenrollment SET enrolled_at = now() - interval '100 days' WHERE student_id = ANY($1)`, []int64{w.liam, w.stella, w.ruth})
	for l, mark := range map[int64]float64{w.liam: 78, w.stella: 51} {
		w.exec(t, `INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score, total_score, finalized_at)
			VALUES ($1, $2, $3, 0, $4, $4, now())`, l, w.maths, w.term, mark)
	}
	return w
}

func (w yearEnd) read(t *testing.T) map[string]any {
	t.Helper()
	return w.must(t, w.head, http.MethodGet, w.url("year-move/"), nil, http.StatusOK)
}

func (w yearEnd) move(t *testing.T, want int, rows ...map[string]any) map[string]any {
	t.Helper()
	return w.must(t, w.head, http.MethodPost, w.url("year-move/"), map[string]any{"year_id": w.year, "learners": rows}, want)
}

func to(learner int64, next string, stream int64) map[string]any {
	return map[string]any{"learner_id": learner, "next": next, "stream_id": stream}
}

// Audit A71 (SR09): no page moved a class to the next level at the end of a year.
func TestASchoolMovesItsLearnersUpAtTheEndOfAYear(t *testing.T) {
	w := newYearEnd(t)
	parent := w.Person("parent", "", 0)
	w.LinkParent(parent, w.liam, "approved")

	page := w.read(t)
	if page["year"] != "2026" || page["next_year"] != "2027" {
		t.Errorf("the years: %v", page)
	}
	level := page["levels"].([]any)[0].(map[string]any)
	streams := level["streams"].([]any)
	if level["name"] != "S1" || level["next"] != "S2" || len(streams) != 1 || streams[0].(map[string]any)["name"] != "S2 East" {
		t.Fatalf("S1 goes to S2 East: %v", level)
	}
	liam, ruth := row(t, level, w.liam), row(t, level, w.ruth)
	if liam["average"] != 78.0 || ruth["average"] != nil || liam["stream_id"] != float64(w.s2) {
		t.Errorf("averages, and where each would go: %v %v", liam, ruth)
	}

	w.move(t, http.StatusOK, to(w.liam, "up", w.s2), to(w.stella, "stay", 0), to(w.ruth, "leave", 0))
	if in := w.in(t, w.liam); !in[w.s2] || !in[w.science2] || in[w.s1] || in[w.maths] {
		t.Errorf("Liam is in S2 and its Mathematics: %v", in)
	}
	if in := w.in(t, w.stella); !in[w.s1] || !in[w.maths] || len(in) != 2 {
		t.Errorf("Stella stays: %v", in)
	}
	if in := w.in(t, w.ruth); len(in) != 0 {
		t.Errorf("Ruth has left: %v", in)
	}
	if n := w.id(t, `SELECT count(*) FROM learner_departures WHERE learner_id = $1 AND kind = 'left' AND ended_at IS NOT NULL`, w.ruth); n != 1 {
		t.Errorf("Ruth's departure is recorded: %d", n)
	}
	if w.Notes(parent, "school_year_move") != 1 || w.Notes(w.stella, "school_year_move") != 1 {
		t.Errorf("Liam's parent and Stella are told")
	}
	if n := w.id(t, `SELECT count(*) FROM grading_subjectgrade WHERE student_id = $1`, w.liam); n != 1 {
		t.Errorf("Liam's marks stay his: %d", n)
	}
	// Each is decided once a year, and the ones decided are off the list.
	for _, l := range w.read(t)["levels"].([]any) {
		if left := l.(map[string]any)["learners"].([]any); len(left) != 0 {
			t.Errorf("nobody is left to move: %v", left)
		}
	}
	w.move(t, http.StatusConflict, to(w.liam, "up", w.s2))
}

func TestLearnersAreMovedOnlyWhenTheYearIsOverAndOnlyWhereTheyCanGo(t *testing.T) {
	w := newYearEnd(t)
	for name, user := range map[string]int64{"a teacher": w.teacher, "the registrar": w.registrar, "another head": w.outsider} {
		if code, _ := w.Call(user, http.MethodGet, w.url("year-move/"), nil); code != http.StatusForbidden {
			t.Errorf("%s: %d", name, code)
		}
	}
	w.move(t, http.StatusBadRequest, to(w.liam, "up", w.s1))
	w.move(t, http.StatusBadRequest, to(w.liam, "sideways", 0))
	w.move(t, http.StatusBadRequest, to(w.liam, "up", w.s2), to(w.liam, "stay", 0))
	w.move(t, http.StatusBadRequest)
	// Someone who joined after the year closed is in this year's class already.
	joined := w.learner(t, "New Learner", "")
	w.Enrol(w.s1, joined)
	w.exec(t, `UPDATE classes_classenrollment SET enrolled_at = now() + interval '1 hour' WHERE student_id = $1`, joined)
	if row(t, w.read(t)["levels"].([]any)[0].(map[string]any), joined) != nil {
		t.Errorf("a learner of the new year is not moved up")
	}
	// All or none: with one seat in S2, neither moves.
	w.exec(t, `UPDATE classes_class SET capacity = 1 WHERE id = $1`, w.s2)
	full := w.move(t, http.StatusConflict, to(w.liam, "up", w.s2), to(w.stella, "up", w.s2))
	if !strings.Contains(full["detail"].(string), "S2 East") || !w.in(t, w.liam)[w.s1] {
		t.Errorf("full: %v", full)
	}
	w.exec(t, `UPDATE scheduling_academicterm SET closed_at = NULL WHERE id = $1`, w.term)
	if page := w.read(t); page["year"] != "" || len(page["levels"].([]any)) != 0 {
		t.Errorf("a year with a term still open moves nobody: %v", page)
	}
	w.move(t, http.StatusConflict, to(w.liam, "up", w.s2))
}

// The last class a school teaches has nowhere to go: its learners leave, unless they repeat.
func TestTheLastClassLeaves(t *testing.T) {
	w := newYearEnd(t)
	s4 := w.stream(t, "S4", "S4", 0)
	amos := w.learner(t, "Amos Opio", "")
	w.Enrol(s4, amos)
	w.exec(t, `UPDATE classes_classenrollment SET enrolled_at = now() - interval '100 days' WHERE student_id = $1`, amos)
	levels := w.read(t)["levels"].([]any)
	last := levels[len(levels)-1].(map[string]any)
	if last["name"] != "S4" || last["next"] != "" {
		t.Fatalf("S4 are leavers: %v", last)
	}
	w.move(t, http.StatusBadRequest, to(amos, "up", w.s2))
	w.move(t, http.StatusOK, to(amos, "leave", 0))
}

// Liam keeps the work he did in S1, and isn't shown last year's S2 work he was never set.
func TestALearnerMovedUpKeepsTheirWorkAndNotLastYearsOfTheNewClass(t *testing.T) {
	w := newYearEnd(t)
	set := func(title string, class int64, due string) int64 {
		a := w.id(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, created_by_id, due_at)
			VALUES ('assignment', 'teacher', 10, now(), '', true, $1, $2, now() + $3::interval) RETURNING id`, title, w.teacher, due)
		w.exec(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, a, class)
		return a
	}
	done := set("Done in S1", w.maths, "-30 days")
	set("Not done in S1", w.maths, "-30 days")
	set("Last year's S2 work", w.science2, "-30 days")
	set("This year's S2 work", w.science2, "7 days")
	w.exec(t, `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data) VALUES ($1, $2, 'submitted', now() - interval '31 days', '{}')`, done, w.liam)
	w.move(t, http.StatusOK, to(w.liam, "up", w.s2))
	work, err := learnerwork.ForLearner(t.Context(), w.Pool, w.liam)
	if err != nil {
		t.Fatal(err)
	}
	titles := []string{}
	for _, x := range work {
		titles = append(titles, x.Title)
	}
	if got := fmt.Sprint(titles); got != "[This year's S2 work Done in S1]" {
		t.Errorf("Liam's work: %s", got)
	}
}
