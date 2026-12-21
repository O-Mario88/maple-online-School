package examreg

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// The learner's National exam registration page (mockup 01): the sittings they may choose, their application with its
// centre number and separate sitting venue, the step they are on, and their saved schools with each one's centre
// number.
func TestTheExamHomeShowsTheApplicationItsVenueAndTheSavedSchools(t *testing.T) {
	s := newWorld(t)
	ctx := context.Background()
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 10); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	number := fmt.Sprintf("U%d", 1000+s.centre%9000)
	annex := fmt.Sprintf("A%d", 1000+s.centre%9000)
	if _, err := s.w.Pool.Exec(ctx, `UPDATE network_exam_centres SET centre_number = $2 WHERE school_id = $1`, s.centre, number); err != nil {
		t.Fatalf("centre number: %v", err)
	}
	var venue, foreign int64
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, address, capacity, verified_at)
		VALUES ($1, $2, 'Centre Annex', 'annex', 'Main Hall', 'Plot 22, Annex Close', 240, now()) RETURNING id`, s.centre, annex).Scan(&venue); err != nil {
		t.Fatalf("venue: %v", err)
	}
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, verified_at) VALUES ($1, $2, 'Other Hall', now()) RETURNING id`,
		s.other, fmt.Sprintf("B%d", 1000+s.other%9000)).Scan(&foreign); err != nil {
		t.Fatalf("other venue: %v", err)
	}
	if _, err := s.w.Pool.Exec(ctx, `INSERT INTO network_saves (user_id, school_id) VALUES ($1, $2), ($1, $3)`, s.learner, s.centre, s.other); err != nil {
		t.Fatalf("saves: %v", err)
	}

	code, app := s.w.Call(s.learner, http.MethodPost, appsURL, map[string]any{"exam": "UCE", "year": s.year, "school": s.centre})
	if code != http.StatusCreated {
		t.Fatalf("create: %d %v", code, app)
	}
	id := int64(app["id"].(float64))
	if want := fmt.Sprintf("EX-%05d", id); app["reference"] != want {
		t.Errorf("the reference reads as the mockups' EX number: %v, want %s", app["reference"], want)
	}
	appURL := fmt.Sprintf("%s%d/", appsURL, id)
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"sitting_centre": foreign}); code != http.StatusBadRequest {
		t.Errorf("a venue of another centre is refused: %d %v", code, res)
	}
	if code, res := s.w.Call(s.learner, http.MethodPatch, appURL, map[string]any{"sitting_centre": venue}); code != http.StatusOK {
		t.Fatalf("choose the venue: %d %v", code, res)
	}

	code, home := s.w.Call(s.learner, http.MethodGet, examsURL+"home/", nil)
	if code != http.StatusOK {
		t.Fatalf("home: %d %v", code, home)
	}
	var uce map[string]any
	for _, e := range home["exams"].([]any) {
		if m := e.(map[string]any); m["code"] == "UCE" {
			uce = m
		}
	}
	if uce == nil || uce["country"] != "Uganda" || uce["board"] != "UNEB" {
		t.Fatalf("UCE is offered in Uganda by UNEB: %v", home["exams"])
	}
	if years := uce["years"].([]any); len(years) == 0 || years[len(years)-1] != float64(s.year) {
		t.Errorf("the sitting's year is offered: %v", years)
	}
	mine := home["application"].(map[string]any)
	if mine["id"] != float64(id) || mine["status"] != "draft" || mine["step"] != "apply" {
		t.Errorf("a draft is at the Apply to school step: %v", mine)
	}
	if school := mine["school"].(map[string]any); school["centre_number"] != number {
		t.Errorf("the school's centre number: %v", school)
	}
	sitting := mine["sitting"].(map[string]any)
	if sitting["code"] != annex || sitting["name"] != "Centre Annex" || sitting["hall"] != "Main Hall" {
		t.Errorf("the separate sitting venue: %v", sitting)
	}
	saved := home["saved"].([]any)
	if len(saved) != 2 {
		t.Fatalf("both saved schools: %v", saved)
	}
	for _, x := range saved {
		if m := x.(map[string]any); m["id"] == float64(s.centre) && (m["centre_number"] != number || !strings.HasPrefix(m["name"].(string), "Centre College")) {
			t.Errorf("the saved centre's name and number: %v", m)
		}
	}

	if code, _ := s.w.Call(s.registrar, http.MethodGet, examsURL+"home/", nil); code != http.StatusForbidden {
		t.Errorf("the page is the learner's: %d", code)
	}
	_, _ = s.w.Pool.Exec(ctx, `DELETE FROM network_saves WHERE user_id = $1`, s.learner)
}
