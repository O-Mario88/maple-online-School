package examreg

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"
)

// The application's Centre step (mockup 06): the registration centre with its board number and places, every venue
// its candidates may sit at with where it is, and the fee split as the board sets it.
func TestTheCentreStepShowsTheCentreItsVenuesAndTheBoardsFeeSplit(t *testing.T) {
	s := newWorld(t)
	ctx := context.Background()
	s.requirement(t)
	today := time.Now()
	split := map[string]any{
		"exam": "UCE", "year": s.year, "category": "private",
		"opens_on": today.AddDate(0, 0, -1).Format(time.DateOnly), "closes_on": today.AddDate(0, 0, 30).Format(time.DateOnly),
		"board_fee_ugx": 220000, "registration_fee_ugx": 50000,
		"documents":  []map[string]any{{"key": "photo", "label": "Passport photo", "required": true}},
		"source_url": "https://uneb.ac.ug/", "verified_on": today.Format(time.DateOnly),
	}
	if code, res := s.w.Call(s.admin, http.MethodPut, examsURL+"requirements/", map[string]any{
		"exam": "UCE", "year": s.year, "category": "private", "opens_on": split["opens_on"], "closes_on": split["closes_on"],
		"board_fee_ugx": 40000, "registration_fee_ugx": 50000, "source_url": "https://uneb.ac.ug/", "verified_on": split["verified_on"],
	}); code != http.StatusBadRequest {
		t.Errorf("a registration fee above the board's whole fee is refused: %d %v", code, res)
	}
	if code, res := s.w.Call(s.admin, http.MethodPut, examsURL+"requirements/", split); code != http.StatusOK {
		t.Fatalf("requirements with the fee split: %d %v", code, res)
	}
	if code, res := s.offer(t, s.centre, s.registrar, 10); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	number := fmt.Sprintf("U%d", 1000+s.centre%9000)
	annex := fmt.Sprintf("A%d", 1000+s.centre%9000)
	if _, err := s.w.Pool.Exec(ctx, `UPDATE network_exam_centres SET centre_number = $2 WHERE school_id = $1`, s.centre, number); err != nil {
		t.Fatalf("centre number: %v", err)
	}
	if _, err := s.w.Pool.Exec(ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, address, capacity, map_lat, map_lng, verified_at)
		VALUES ($1, $2, 'Centre College', 'main', 'Assembly Hall', 'Plot 18, Lakeview Road', 1200, 0.32390, 32.57960, now()),
		       ($1, $3, 'Centre Annex', 'annex', 'Main Hall', 'Plot 22, Annex Close', 1500, 0.32210, 32.58480, now())`,
		s.centre, number, annex); err != nil {
		t.Fatalf("venues: %v", err)
	}

	app := s.draft(t, s.learner)
	url := fmt.Sprintf("%s%d/centre/", appsURL, id(app["id"]))
	code, res := s.w.Call(s.learner, http.MethodGet, url, nil)
	if code != http.StatusOK {
		t.Fatalf("centre step: %d %v", code, res)
	}
	centre := res["centre"].(map[string]any)
	if centre["centre_number"] != number || centre["capacity"] != float64(10) || centre["places_left"] != float64(10) {
		t.Errorf("the registration centre's number and places: %v", centre)
	}
	if centre["exam_name"] != "Uganda Certificate of Education" || centre["board_name"] == "" {
		t.Errorf("the selected examination and its board: %v", centre)
	}
	venues := res["venues"].([]any)
	if len(venues) != 2 {
		t.Fatalf("both venues: %v", venues)
	}
	main, other := venues[0].(map[string]any), venues[1].(map[string]any)
	if main["code"] != number || main["kind"] != "main" || main["address"] != "Plot 18, Lakeview Road" || main["lat"] != 0.3239 {
		t.Errorf("the centre's own venue first, with where it is: %v", main)
	}
	if other["code"] != annex || other["capacity"] != float64(1500) || other["lng"] != 32.5848 {
		t.Errorf("the annex: %v", other)
	}

	code, full := s.w.Call(s.learner, http.MethodGet, fmt.Sprintf("%s%d/", appsURL, id(app["id"])), nil)
	if code != http.StatusOK {
		t.Fatalf("application: %d %v", code, full)
	}
	fees := full["fees"].(map[string]any)
	if fees["registration_fee_ugx"] != float64(50000) || fees["examination_fee_ugx"] != float64(170000) ||
		fees["centre_charge_ugx"] != float64(30000) || fees["total_ugx"] != float64(250000) {
		t.Errorf("the board's registration and examination fees, the centre's charge and the total: %v", fees)
	}

	if code, _ := s.w.Call(s.second, http.MethodGet, url, nil); code != http.StatusNotFound {
		t.Errorf("another learner can't read it: %d", code)
	}
}
