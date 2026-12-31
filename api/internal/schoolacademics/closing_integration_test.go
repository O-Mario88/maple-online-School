package schoolacademics

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
)

type calendar struct {
	world
	year, term, next, class int64
}

func (w world) made(t *testing.T, path string, body map[string]any) int64 {
	t.Helper()
	return int64(w.must(t, w.head, http.MethodPost, w.url(path), body, http.StatusCreated)["id"].(float64))
}

func (w calendar) termURL(id int64, rest string) string {
	return w.url(fmt.Sprintf("terms/%d/%s", id, rest))
}

// newCalendar is a school in the last days of Term 3, with Term 1 to come and a learner whose mark is in.
func newCalendar(t *testing.T) calendar {
	w := calendar{world: newWorld(t)}
	w.year = w.made(t, "years/", map[string]any{"name": "2026/2027", "start_date": "2026-10-01", "end_date": "2027-12-10", "is_current": true})
	w.term = w.made(t, "terms/", map[string]any{"name": "Term 3", "year_id": w.year, "start_date": "2026-11-09", "end_date": "2026-11-20", "is_current": true,
		"breaks": []map[string]any{{"name": "Holiday", "start_date": "2026-11-12", "end_date": "2026-11-12"}}})
	w.next = w.made(t, "terms/", map[string]any{"name": "Term 1", "year_id": w.year, "start_date": "2027-02-01", "end_date": "2027-05-01"})
	w.class = w.Class(w.school, w.teacher)
	w.exec(t, `UPDATE classes_class SET title = 'S1' WHERE id = $1`, w.class)
	w.Enrol(w.class, w.learner)
	w.exec(t, `INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, formative_score, summative_score, total_score, finalized_at)
		VALUES ($1, $2, $3, 0, 60, 60, now())`, w.learner, w.class, w.term)
	return w
}

func (w calendar) approve(t *testing.T) {
	w.exec(t, `INSERT INTO school_report_signoffs (class_id, term_id, step, by_id) VALUES ($1, $2, 'head_teacher', $3)`, w.class, w.term, w.head)
}

// Audit A70 (SR08): a term could not be closed.
func TestASchoolClosesATermOnceItIsOverAndItsMarksApproved(t *testing.T) {
	w := newCalendar(t)
	w.exec(t, `INSERT INTO attendance_dailyregister (institution_id, term_id, student_id, record_date, status, created_at)
		VALUES ($1, $2, $3, '2026-11-10', 'present', now()), ($1, $2, $3, '2026-11-14', 'present', now())`, w.school, w.term, w.learner)

	w.must(t, w.teacher, http.MethodPost, w.termURL(w.term, "close/"), nil, http.StatusForbidden)
	before := w.must(t, w.head, http.MethodGet, w.termURL(w.term, "closing/"), nil, http.StatusOK)
	if cards := obj(before["cards"]); cards["done"] != float64(0) || cards["of"] != float64(1) {
		t.Errorf("cards: %v", cards)
	}
	// Ten weekdays, less the holiday; the register taken on a Saturday is no school day's.
	if days := obj(before["registers"]); days["done"] != float64(1) || days["of"] != float64(9) {
		t.Errorf("register days: %v", days)
	}
	if next := obj(before["next"]); next["name"] != "Term 1" || next["start_date"] != "2027-02-01" {
		t.Errorf("next: %v", next)
	}
	if fmt.Sprint(before["not_approved"]) != "[S1]" || !strings.Contains(before["blocked"].(string), "Approve the marks of S1") {
		t.Errorf("waiting for approval: %v", before)
	}
	w.must(t, w.head, http.MethodPost, w.termURL(w.term, "close/"), nil, http.StatusConflict)
	w.approve(t)
	w.must(t, w.head, http.MethodPost, w.termURL(w.term, "close/"), nil, http.StatusOK)

	terms := w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)["terms"]
	if got := named(terms, "Term 3"); got["status"] != "completed" || got["closed"] != true || got["progress"] != float64(100) {
		t.Errorf("closed: %v", got)
	}
	if got := named(terms, "Term 1"); got["status"] != "active" || got["closed"] != false {
		t.Errorf("the next one runs: %v", got)
	}
	if by := w.id(t, `SELECT closed_by FROM scheduling_academicterm WHERE id = $1`, w.term); by != w.head {
		t.Errorf("closed by %d", by)
	}
	// It takes no more changes and can't run again.
	w.must(t, w.head, http.MethodPost, w.termURL(w.term, "close/"), nil, http.StatusConflict)
	w.must(t, w.head, http.MethodPatch, w.termURL(w.term, ""), map[string]any{"is_current": true}, http.StatusConflict)
	if err := schoolterm.Open(t.Context(), dbgen.New(w.Pool), w.term); err == nil || !strings.Contains(err.Error(), "Term 3 is closed") {
		t.Errorf("a change to it: %v", err)
	}
	if err := schoolterm.Open(t.Context(), dbgen.New(w.Pool), w.next); err != nil {
		t.Errorf("a change to the next: %v", err)
	}
}

func TestATermIsNotClosedBeforeItsLastDay(t *testing.T) {
	w := newCalendar(t)
	w.approve(t)
	w.must(t, w.head, http.MethodPatch, w.termURL(w.term, ""), map[string]any{"end_date": "2026-11-21"}, http.StatusOK)
	refused := w.must(t, w.head, http.MethodPost, w.termURL(w.term, "close/"), nil, http.StatusConflict)
	if !strings.Contains(refused["detail"].(string), "ends on 21 November 2026") {
		t.Errorf("why: %v", refused)
	}
	w.must(t, w.outsider, http.MethodGet, w.termURL(w.term, "closing/"), nil, http.StatusForbidden)
	w.must(t, w.head, http.MethodGet, w.termURL(w.term+1_000_000, "closing/"), nil, http.StatusNotFound)
}

// With no term to follow, the closed one stays the school's latest until the next is added, which then runs.
func TestTheNextTermAddedAfterAClosedOneRuns(t *testing.T) {
	w := newCalendar(t)
	w.approve(t)
	w.exec(t, `DELETE FROM scheduling_academicterm WHERE id = $1`, w.next)
	w.must(t, w.head, http.MethodPost, w.termURL(w.term, "close/"), nil, http.StatusOK)
	if got := named(w.must(t, w.head, http.MethodGet, w.url(""), nil, http.StatusOK)["terms"], "Term 3"); got["status"] != "completed" {
		t.Errorf("a closed term is not running: %v", got)
	}
	id := w.made(t, "terms/", map[string]any{"name": "Term 1", "year_id": w.year, "start_date": "2027-02-01", "end_date": "2027-05-01"})
	if active := w.id(t, `SELECT id FROM scheduling_academicterm WHERE institution_id = $1 AND is_active`, w.school); active != id {
		t.Errorf("running: %d", active)
	}
}

// Work handed in during the term and not marked is counted, whichever way it was set.
func TestClosingCountsTheWorkNotMarked(t *testing.T) {
	w := newCalendar(t)
	at := time.Date(2026, 11, 18, 9, 0, 0, 0, time.UTC)
	work := w.id(t, `INSERT INTO assessments_assessment (type, source, max_score, created_at, instructions, is_published, title, created_by_id)
		VALUES ('assignment', 'teacher', 10, now(), '', true, 'Fractions', $1) RETURNING id`, w.teacher)
	w.exec(t, `INSERT INTO assessment_classes (assessment_id, class_id) VALUES ($1, $2)`, work, w.class)
	w.exec(t, `INSERT INTO assessments_submission (assessment_id, student_id, status, submitted_at, answers_data) VALUES ($1, $2, 'submitted', $3, '{}')`, work, w.learner, at)
	if got := w.must(t, w.head, http.MethodGet, w.termURL(w.term, "closing/"), nil, http.StatusOK); got["unmarked"] != float64(1) {
		t.Errorf("unmarked: %v", got["unmarked"])
	}
	w.exec(t, `UPDATE assessments_submission SET status = 'graded' WHERE assessment_id = $1`, work)
	if got := w.must(t, w.head, http.MethodGet, w.termURL(w.term, "closing/"), nil, http.StatusOK); got["unmarked"] != float64(0) {
		t.Errorf("once marked: %v", got["unmarked"])
	}
}

// Audit A70 (SR-term-overlap): two terms could cover the same days.
func TestTwoTermsNeverCoverTheSameDay(t *testing.T) {
	w := newCalendar(t)
	refused := w.must(t, w.head, http.MethodPost, w.url("terms/"), map[string]any{"name": "Extra", "year_id": w.year, "start_date": "2027-05-01", "end_date": "2027-06-01"}, http.StatusBadRequest)
	if !strings.Contains(refused["detail"].(string), "Term 1 already covers") {
		t.Errorf("why: %v", refused)
	}
	w.must(t, w.head, http.MethodPatch, w.termURL(w.next, ""), map[string]any{"start_date": "2026-11-20"}, http.StatusBadRequest)
	w.must(t, w.head, http.MethodPatch, w.termURL(w.next, ""), map[string]any{"start_date": "2026-11-21"}, http.StatusOK)
}

// A subject's class never approves a card of its own (acceptance retest, 31 Dec 2026), so the stream's approval is the
// one its marks wait for.
func TestATermClosesOnTheStreamsApprovalOfItsSubjectClasses(t *testing.T) {
	w := newCalendar(t)
	t.Cleanup(func() {
		for _, q := range []string{`UPDATE classes_class SET institution_subject_id = NULL WHERE institution_id = $1`,
			`DELETE FROM institutions_institutionsubject WHERE institution_id = $1`} {
			if _, err := w.Pool.Exec(context.Background(), q, w.school); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	stream := w.Class(w.school, w.teacher)
	w.exec(t, `UPDATE classes_class SET title = 'S1 East', is_stream = true, class_level_id = (SELECT class_level_id FROM classes_class WHERE id = $2) WHERE id = $1`, stream, w.class)
	w.Enrol(stream, w.learner)
	w.exec(t, `WITH offered AS (INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		VALUES (true, '', $2, 2) ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id)
		UPDATE classes_class SET institution_subject_id = offered.id FROM offered WHERE classes_class.id = $1`, w.class, w.school)

	before := w.must(t, w.head, http.MethodGet, w.termURL(w.term, "closing/"), nil, http.StatusOK)
	if fmt.Sprint(before["not_approved"]) != "[S1 East]" {
		t.Errorf("waiting for approval: %v", before["not_approved"])
	}
	w.approve(t) // the subject's class: it signs for nobody
	w.must(t, w.head, http.MethodPost, w.termURL(w.term, "close/"), nil, http.StatusConflict)
	w.class = stream
	w.approve(t)
	w.must(t, w.head, http.MethodPost, w.termURL(w.term, "close/"), nil, http.StatusOK)
}
