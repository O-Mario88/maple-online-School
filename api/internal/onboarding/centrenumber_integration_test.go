package onboarding_test

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

const profilePath = "/api/v1/schools/onboarding/profile/"

// number is a centre number no other school of the database has.
func number(school int64) string { return fmt.Sprintf("U%d", 1_000_000+school) }

func (s world) saveNumber(t *testing.T, value any) (int, map[string]any) {
	t.Helper()
	over := map[string]any{"school": s.school, "name": "Onboard " + number(s.school), "type": "Secondary School"}
	if value != nil {
		over["exam_centre_number"] = value
	}
	return s.Call(s.head, http.MethodPost, profilePath, profile(over))
}

func isCentre(t *testing.T, w *testkit.World, school int64) bool {
	t.Helper()
	return scalar[bool](t, w, `SELECT is_exam_centre($1)`, school)
}

func TestASchoolGivesItsExamCentreNumberInStepOne(t *testing.T) {
	s := setup(t)
	want := number(s.school)
	code, out := s.saveNumber(t, " "+strings.ToLower(want)+" ")
	if code != http.StatusOK || out["profile"].(map[string]any)["exam_centre_number"] != want {
		t.Fatalf("the number: %d %v", code, out)
	}
	if !isCentre(t, s.World, s.school) {
		t.Error("a verified school with a number is an examination centre, with nothing else to set up")
	}
	got := scalar[string](t, s.World, `SELECT concat_ws(' ', array_to_string(c.boards, ','), array_to_string(c.exams, ','), v.kind, v.code, v.address)
		FROM network_exam_centres c JOIN exam_sitting_centres v USING (school_id) WHERE c.school_id = $1`, s.school)
	if got != "UNEB UCE,UACE main "+want+" 123 Acacia Road, Kampala" {
		t.Errorf("the centre and where its candidates sit: %q", got)
	}
	// A save that says nothing of the number keeps it; an empty one takes it off.
	if code, out = s.saveNumber(t, nil); code != http.StatusOK || !isCentre(t, s.World, s.school) {
		t.Errorf("a save without the number: %d %v", code, out)
	}
	if code, out = s.saveNumber(t, ""); code != http.StatusOK || isCentre(t, s.World, s.school) {
		t.Errorf("taking the number off: %d %v", code, out)
	}
}

func TestACentreNumberDoesNotMakeAnUnverifiedSchoolACentre(t *testing.T) {
	s := setup(t)
	exec(t, s.World, `UPDATE institutions_institution SET verified_at = NULL WHERE id = $1`, s.school)
	if code, out := s.saveNumber(t, number(s.school)); code != http.StatusOK {
		t.Fatalf("the number is kept: %d %v", code, out)
	}
	if isCentre(t, s.World, s.school) {
		t.Error("a school can't make itself a centre before Maple has verified it")
	}
	exec(t, s.World, `UPDATE institutions_institution SET verified_at = now() WHERE id = $1`, s.school)
	if !isCentre(t, s.World, s.school) {
		t.Error("once Maple verifies the school, its number is enough")
	}
}

func TestACentreNumberIsOneSchoolsAndLooksLikeOne(t *testing.T) {
	s := setup(t)
	other := s.World.School("Other School")
	exec(t, s.World, `INSERT INTO network_exam_centres (school_id, boards, exams, centre_number) VALUES ($1, '{UNEB}', '{UCE}', $2)`, other, number(other))
	if code, out := s.saveNumber(t, number(other)); code != http.StatusBadRequest || !strings.Contains(fmt.Sprint(out["detail"]), "another school") {
		t.Errorf("another school's number: %d %v", code, out)
	}
	for _, bad := range []string{"U", "U 04 21", "U0421!", strings.Repeat("9", 17)} {
		if code, out := s.saveNumber(t, bad); code != http.StatusBadRequest {
			t.Errorf("%q: %d %v", bad, code, out)
		}
	}
}

func TestACentreNumberStaysWhileCandidatesApplyUnderIt(t *testing.T) {
	s := setup(t)
	if code, out := s.saveNumber(t, number(s.school)); code != http.StatusOK {
		t.Fatalf("the number: %d %v", code, out)
	}
	learner := s.Person("student", "", 0)
	requirement := scalar[int64](t, s.World, `INSERT INTO national_exam_requirements (exam_code, exam_year, candidate_category, version, opens_on, closes_on,
			board_fee_ugx, source_url, verified_on, verified_by)
		VALUES ('UCE', 2099, 'private', $1, current_date, current_date, 0, 'https://uneb.ac.ug/', current_date, $2) RETURNING id`, s.school, s.head)
	exec(t, s.World, `INSERT INTO exam_registration_applications (learner_id, school_id, exam_code, exam_year, requirement_id, status)
		VALUES ($1, $2, 'UCE', 2099, $3, 'submitted')`, learner, s.school, requirement)
	t.Cleanup(func() {
		for _, q := range []string{`DELETE FROM exam_registration_applications WHERE requirement_id = $1`, `DELETE FROM national_exam_requirements WHERE id = $1`} {
			if _, err := s.Pool.Exec(context.Background(), q, requirement); err != nil {
				t.Errorf("cleanup: %v", err)
			}
		}
	})
	for _, value := range []string{"", "U99" + number(s.school)[1:]} {
		if code, out := s.saveNumber(t, value); code != http.StatusConflict {
			t.Errorf("changing it to %q: %d %v", value, code, out)
		}
	}
	if code, out := s.saveNumber(t, number(s.school)); code != http.StatusOK {
		t.Errorf("the same number: %d %v", code, out)
	}
}
