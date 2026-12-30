package schoolreportcards_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/reports"
)

// The acceptance audit's A06: a card was dated by the calendar year its term began in, though the school had named its
// academic year itself. The card, its ID, its public check and the family's copy all say the school's year.
func TestACardIsOfTheAcademicYearTheSchoolNamed(t *testing.T) {
	s := setup(t)
	year := scalar[int64](t, s.World, `INSERT INTO school_academic_years (institution_id, name, start_date, end_date, is_current)
		VALUES ($1, '2031', current_date - 40, current_date + 300, true) RETURNING id`, s.school)
	if _, err := s.Pool.Exec(t.Context(), `UPDATE scheduling_academicterm SET academic_year_id = $2 WHERE id = $1`, s.term, year); err != nil {
		t.Fatal(err)
	}
	s.allMarked(t)
	if c := s.card(t, s.head, s.amy, http.StatusOK); c["year"] != 2031.0 {
		t.Errorf("before it is published the card is of %v, want 2031", c["year"])
	}
	s.approve(t)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	c := s.card(t, s.head, s.amy, http.StatusOK)
	id := fmt.Sprint(c["verification"])
	if c["year"] != 2031.0 || !strings.HasPrefix(id, "MLP-2031-") {
		t.Errorf("the published card is of %v, ID %s", c["year"], id)
	}
	if code, checked := s.Call(0, http.MethodGet, "/api/v1/verify/report-cards/"+id+"/", nil); code != http.StatusOK || checked["year"] != 2031.0 {
		t.Errorf("the public check says %d %v", code, checked["year"])
	}
	// The school renames its year afterwards: the card stays as it was signed.
	if _, err := s.Pool.Exec(t.Context(), `UPDATE school_academic_years SET name = '2032' WHERE id = $1`, year); err != nil {
		t.Fatal(err)
	}
	if c := s.card(t, s.head, s.amy, http.StatusOK); c["year"] != 2031.0 {
		t.Errorf("a signed card's year changed to %v", c["year"])
	}
}

// Nobody has a place in class before they have a mark, and a learner with none isn't placed below those who have.
func TestALearnerWithNoMarkHasNoPlaceInClass(t *testing.T) {
	s := setup(t)
	if c := s.card(t, s.head, s.amy, http.StatusOK); c["position"] != 0.0 {
		t.Errorf("before any mark Amy is placed %v", c["position"])
	}
	s.mark(t, s.maths, s.ben, 60)
	if c := s.card(t, s.head, s.ben, http.StatusOK); c["position"] != 1.0 || c["size"] != 2.0 {
		t.Errorf("Ben, the only one marked, is placed %v of %v", c["position"], c["size"])
	}
	if c := s.card(t, s.head, s.amy, http.StatusOK); c["position"] != 0.0 {
		t.Errorf("Amy, still with no mark, is placed %v", c["position"])
	}
}

// A mark entered out of 100 is shown as that, under its subject's name, never as so many out of 80.
func TestAMarkOutOf100IsNotSplit(t *testing.T) {
	s := setup(t)
	reports.NewHandler(reports.NewPostgresStore(s.Pool), s.Ids, s.Auth.RequireUser).Mount(s.Router.(chi.Router))
	s.allMarked(t)
	s.approve(t)
	s.call(t, s.head, http.MethodPost, "publish/", map[string]any{"term": s.term, "class": s.class}, http.StatusOK)
	id := scalar[int64](t, s.World, `SELECT id FROM grading_reportcard WHERE student_id = $1 AND term_id = $2`, s.amy, s.term)
	_, card := s.Call(s.head, http.MethodGet, fmt.Sprintf("/api/v1/grading/reports/%d/", id), nil)
	names := []string{}
	for _, m := range list(t, card["subjects"]) {
		names = append(names, fmt.Sprint(m["subject_name"]))
		if m["out_of_100"] != true {
			t.Errorf("%v was entered out of 100: %v", m["subject_name"], m)
		}
	}
	if got := strings.Join(names, ", "); !strings.Contains(got, "English") || !strings.Contains(got, "Mathematics") {
		t.Errorf("each mark names its subject: %s", got)
	}
}
