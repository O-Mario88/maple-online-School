package teacherclasses

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
)

// The classes a school gave a teacher count on their page, a learner in two of them once; the New Class box offers those
// classes, and a class space made on one takes its level, subject and term from it (audit A11).
func TestAClassSpaceIsMadeOnOneOfTheTeachersClasses(t *testing.T) {
	w := joinWorld(t)
	ctx := context.Background()
	school := w.School("Class Space School")
	teacher := w.Person("teacher", "subject_teacher", school)
	stream, maths := w.Class(school, teacher), w.Class(school, teacher)
	learner := w.Person("student", "student", school)
	w.Enrol(stream, learner)
	w.Enrol(maths, learner)
	var level string
	if err := w.Pool.QueryRow(ctx, `UPDATE classes_class SET is_stream = (id = $1) WHERE id IN ($1, $2)
		RETURNING (SELECT name FROM curriculum_classlevel v WHERE v.id = class_level_id)`, stream, maths).Scan(&level); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Pool.Exec(ctx, `INSERT INTO scheduling_academicterm (name, start_date, end_date, is_active, institution_id)
		VALUES ('Term 1', '2027-02-02', '2027-04-30', true, $1)`, school); err != nil {
		t.Fatal(err)
	}
	at := map[string]string{"X-Maple-School": fmt.Sprint(school)}
	page := func() map[string]any {
		t.Helper()
		status, out := w.CallWithHeaders(teacher, http.MethodGet, pathSpaces, nil, at)
		if status != http.StatusOK {
			t.Fatalf("classes: %d %v", status, out)
		}
		return out
	}

	p := page()
	counts := p["counts"].(map[string]any)
	if counts["active"] != float64(2) || counts["total_students"] != float64(1) {
		t.Errorf("counts = %v, want 2 classes and 1 learner", counts)
	}
	if p["term_title"] != "Term 1" || p["term_dates"] != "2 Feb – 30 Apr" || p["needs_class"] != true || len(p["classes"].([]any)) != 2 {
		t.Errorf("the New Class box: %v %v %v %v", p["term_title"], p["term_dates"], p["needs_class"], p["classes"])
	}

	status, made := w.CallWithHeaders(teacher, http.MethodPost, pathSpaces, map[string]any{"title": "Evening revision", "class_id": maths}, at)
	if status != http.StatusCreated || made["grade_level"] != level || made["subject"] == "Mathematics" ||
		made["term_title"] != "Term 1" || made["term_dates"] != "2 Feb – 30 Apr" {
		t.Fatalf("a space on the class: %d %v", status, made)
	}
	if counts := page()["counts"].(map[string]any); counts["active"] != float64(2) || counts["total_students"] != float64(1) {
		t.Errorf("with the space: %v, want the class counted once", counts)
	}

	// The space stands for the class in the list, so it is the way to the class's marks once the class has a subject.
	space := func() map[string]any { return page()["spaces"].([]any)[0].(map[string]any) }
	if got := space()["marks_class"]; got != nil {
		t.Errorf("a class of no subject has marks to enter: %v", got)
	}
	if _, err := w.Pool.Exec(ctx, `WITH s AS (INSERT INTO curriculum_subject (name) VALUES ('Marks Subject ' || $2::bigint) RETURNING id),
		o AS (INSERT INTO institutions_institutionsubject (institution_id, subject_id, is_offered) SELECT $2, id, true FROM s RETURNING id)
		UPDATE classes_class SET institution_subject_id = (SELECT id FROM o) WHERE id = $1`, maths, school); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `UPDATE classes_class SET institution_subject_id = NULL WHERE id = $1`, maths)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM institutions_institutionsubject WHERE institution_id = $1`, school)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE name = 'Marks Subject ' || $1::bigint`, school)
	})
	if got := space()["marks_class"]; got != float64(maths) {
		t.Errorf("the space leads to the marks of %v, want class %d", got, maths)
	}
}

// A teacher with no school picks from the levels and subjects taught in their country, and starts on the usual term.
func TestAnIndependentTeachersBoxOffersTheCurriculum(t *testing.T) {
	w := joinWorld(t)
	ctx := context.Background()
	teacher := w.Person("teacher", "", 0)
	subject := fmt.Sprintf("Box Subject %d", teacher)
	if _, err := w.Pool.Exec(ctx, `WITH home AS (UPDATE accounts_user SET country_code = 'UG' WHERE id = $1),
		s AS (INSERT INTO curriculum_subject (name) VALUES ($2) RETURNING id)
		INSERT INTO curriculum_topic (name, "order", class_level_id, subject_id)
		SELECT 'Sets', 1, (SELECT id FROM curriculum_classlevel WHERE offered AND name = 'S1' LIMIT 1), id FROM s`, teacher, subject); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_topic WHERE subject_id = (SELECT id FROM curriculum_subject WHERE name = $1)`, subject)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM curriculum_subject WHERE name = $1`, subject)
	})
	_, p := w.Call(teacher, http.MethodGet, pathSpaces, nil)
	levels, subjects := p["grade_levels"].([]any), p["subjects"].([]any)
	if len(levels) == 0 || !slices.Contains(subjects, any(subject)) || p["needs_class"] != false || p["term_title"] != schoolterm.Usual(time.Now()) {
		t.Fatalf("levels %v, subjects %v, needs class %v, term %v", levels, subjects, p["needs_class"], p["term_title"])
	}
	seen := map[any]bool{}
	for _, l := range levels {
		if l == "Grade 9" || seen[l] {
			t.Errorf("a Ugandan teacher is offered %v (all: %v)", l, levels)
		}
		seen[l] = true
	}
}
