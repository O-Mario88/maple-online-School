package schoolreportcards_test

import (
	"fmt"
	"net/http"
	"testing"
)

// ownScale gives the school a grading scale for the class's level: Distinction from 85, Credit from 45 and Working
// below, with a pass mark of 40.
func ownScale(t *testing.T, s world, name string, inUse bool) int64 {
	t.Helper()
	level := scalar[int64](t, s.World, `SELECT cl.level_id FROM classes_class c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = $1`, s.class)
	id := scalar[int64](t, s.World, `INSERT INTO school_grading_scales (institution_id, education_level_id, name, kind, pass_mark, is_active)
		VALUES ($1, $2, $3, 'descriptors', 40, $4) RETURNING id`, s.school, level, name, inUse)
	if _, err := s.Pool.Exec(t.Context(), `INSERT INTO school_grading_bands (scale_id, position, label, min_score, max_score, descriptor) VALUES
		($1, 1, 'Distinction', 85, 100, 'Leads the class'), ($1, 2, 'Credit', 45, 84, 'On track'), ($1, 3, 'Working', 0, 44, 'Getting there')`, id); err != nil {
		t.Fatal(err)
	}
	return id
}

func enterMaths(t *testing.T, s world, amy, ben float64) map[string]any {
	t.Helper()
	body := map[string]any{"term": s.term, "class": s.class, "subject": s.maths, "marks": []map[string]any{
		{"student": s.amy, "mark": amy}, {"student": s.ben, "mark": ben},
	}}
	s.call(t, s.mathsTeacher, http.MethodPut, "marks/", body, http.StatusOK)
	return s.call(t, s.head, http.MethodGet, fmt.Sprintf("?term=%d&class=%d&subject=%d", s.term, s.class, s.maths), nil, http.StatusOK)
}

func TestMarksAreGradedOnTheSchoolsOwnScaleInUseForTheClassesLevel(t *testing.T) {
	s := setup(t)

	// A scale the school has written but not put in use changes nothing: Maple's primary scale still grades.
	ownScale(t, s, "Draft Scale", false)
	page := enterMaths(t, s, 92, 48)
	if amy, ben := learnerRow(t, page, s.amy), learnerRow(t, page, s.ben); amy["grade"] != "A+" || ben["grade"] != "D" || ben["status"] != "needs_review" {
		t.Fatalf("a scale not in use is not read: %v %v", amy, ben)
	}

	// Once the school's own scale is in use, its bands and its pass mark govern.
	ownScale(t, s, "Our Scale", true)
	page = enterMaths(t, s, 92, 48)
	amy, ben := learnerRow(t, page, s.amy), learnerRow(t, page, s.ben)
	if amy["grade"] != "Distinction" || ben["grade"] != "Credit" {
		t.Fatalf("the school's bands grade the marks: %v %v", amy, ben)
	}
	if c := s.call(t, s.head, http.MethodGet, fmt.Sprintf("cards/%d/?term=%d&class=%d", s.amy, s.term, s.class), nil, http.StatusOK); c["scale"] != "Our Scale, the school's own" {
		t.Errorf("the card names the school's scale: %v", c["scale"])
	}
	if ben["status"] != "submitted" {
		t.Fatalf("48 passes on a scale whose pass mark is 40: %v", ben)
	}
	letter := scalar[string](t, s.World, `SELECT grade_letter FROM grading_subjectgrade WHERE student_id = $1 AND subject_id = $2 AND term_id = $3`, s.amy, s.maths, s.term)
	descriptor := scalar[string](t, s.World, `SELECT descriptor FROM grading_subjectgrade WHERE student_id = $1 AND subject_id = $2 AND term_id = $3`, s.amy, s.maths, s.term)
	if letter != "Distinction" || descriptor != "Leads the class" {
		t.Fatalf("the stored grade is the school's: %q %q", letter, descriptor)
	}

	// A mark between two whole bands belongs to the lower one; a mark under the pass mark still needs review.
	page = enterMaths(t, s, 84.5, 39)
	amy, ben = learnerRow(t, page, s.amy), learnerRow(t, page, s.ben)
	if amy["grade"] != "Credit" || ben["grade"] != "Working" || ben["status"] != "needs_review" {
		t.Fatalf("84.5 is Credit and 39 is under the pass mark: %v %v", amy, ben)
	}
}

func TestAnotherSchoolsOrAnotherLevelsScaleIsNotRead(t *testing.T) {
	s := setup(t)
	other := scalar[int64](t, s.World, `SELECT institution_id FROM institutions_institutionmembership WHERE user_id = $1`, s.outsider)
	level := scalar[int64](t, s.World, `SELECT cl.level_id FROM classes_class c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id WHERE c.id = $1`, s.class)
	elsewhere := scalar[int64](t, s.World, `SELECT id FROM curriculum_educationlevel WHERE id <> $1 ORDER BY id LIMIT 1`, level)
	for _, at := range []struct{ school, level int64 }{{other, level}, {s.school, elsewhere}} {
		id := scalar[int64](t, s.World, `INSERT INTO school_grading_scales (institution_id, education_level_id, name, kind, pass_mark, is_active)
			VALUES ($1, $2, 'Not This Class', 'letters', 10, true) RETURNING id`, at.school, at.level)
		if _, err := s.Pool.Exec(t.Context(), `INSERT INTO school_grading_bands (scale_id, position, label, min_score, max_score) VALUES ($1, 1, 'Z', 0, 100)`, id); err != nil {
			t.Fatal(err)
		}
	}
	page := enterMaths(t, s, 92, 48)
	if amy, ben := learnerRow(t, page, s.amy), learnerRow(t, page, s.ben); amy["grade"] != "A+" || ben["grade"] != "D" || ben["status"] != "needs_review" {
		t.Fatalf("only the school's own scale for the class's level is read: %v %v", amy, ben)
	}
}
