package examreg

import (
	"context"
	"fmt"
	"net/http"
	"testing"
)

// result records a year's verified (or refused) pass rate for a school, with its evidence.
func (s world) result(t *testing.T, school int64, exam string, year, rate int, decision string) {
	t.Helper()
	ctx := context.Background()
	var file string
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
		VALUES ($1, 'image/png', 1, repeat('0', 64), $2) RETURNING id::text`, s.admin,
		fmt.Sprintf("test-result-%d-%s-%d-%d", school, exam, year, rate)).Scan(&file); err != nil {
		t.Fatalf("evidence: %v", err)
	}
	if _, err := s.w.Pool.Exec(ctx, `INSERT INTO network_result_submissions (school_id, exam, year, pass_rate, source, evidence, submitted_by, decision, decided_by, decided_at)
		VALUES ($1, $2, $3, $4, 'UNEB', $5, $6, $7, $6, now())`, school, exam, year, rate, file, s.admin, decision); err != nil {
		t.Fatalf("result: %v", err)
	}
	t.Cleanup(func() {
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM network_result_submissions WHERE evidence = $1`, file)
		_, _ = s.w.Pool.Exec(ctx, `DELETE FROM media_files WHERE id = $1`, file)
	})
}

func (s world) centresOf(t *testing.T, user int64, query string) map[string]any {
	t.Helper()
	code, res := s.w.Call(user, http.MethodGet, fmt.Sprintf("%scentres/?exam=UCE&year=%d%s", examsURL, s.year, query), nil)
	if code != http.StatusOK {
		t.Fatalf("centres: %d %v", code, res)
	}
	return res
}

func centreIn(t *testing.T, res map[string]any, school int64) map[string]any {
	t.Helper()
	for _, c := range res["results"].([]any) {
		if c := c.(map[string]any); id(c["school"]) == school {
			return c
		}
	}
	t.Fatalf("the centre isn't listed: %v", res)
	return nil
}

func TestACentreIsListedWithItsVenueVerifiedResultsDistanceAndWhetherItIsOpen(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 2); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	ctx := context.Background()
	if _, err := s.w.Pool.Exec(ctx, `INSERT INTO exam_sitting_centres (school_id, code, name, kind, hall, capacity, verified_at)
		VALUES ($1, $2, 'Centre Annex', 'annex', 'Block B', 100, now()), ($1, $3, 'Centre College', 'main', 'Main Hall', 300, now())`,
		s.centre, fmt.Sprintf("TA%d", s.centre), fmt.Sprintf("TM%d", s.centre)); err != nil {
		t.Fatalf("venues: %v", err)
	}
	s.result(t, s.centre, "UCE", 2024, 71, "approved")
	s.result(t, s.centre, "UCE", 2025, 83, "approved")
	s.result(t, s.centre, "UCE", 2023, 99, "rejected")
	s.result(t, s.centre, "UACE", 2025, 55, "approved")

	res := s.centresOf(t, s.learner, "")
	c := centreIn(t, res, s.centre)
	venues := c["venues"].([]any)
	if v := venues[0].(map[string]any); len(venues) != 2 || v["name"] != "Centre College" || v["hall"] != "Main Hall" || v["code"] == "" {
		t.Errorf("every venue, the main one first: %v", venues)
	}
	years := c["results"].([]any)
	if len(years) != 2 || id(years[0].(map[string]any)["rate"]) != 71 || id(years[1].(map[string]any)["rate"]) != 83 {
		t.Errorf("only this examination's verified results, oldest first: %v", years)
	}
	if c["availability"] != "open" || c["saved"] != false || c["distance_km"] != nil {
		t.Errorf("open, not saved, and no distance until the learner's district is known: %v", c)
	}
	if res["near"] != "" || res["application"] != nil || len(res["districts"].([]any)) == 0 {
		t.Errorf("no district or application yet, and the districts to choose from: %v", res)
	}

	near := s.centresOf(t, s.learner, "&near=Mbarara")
	km, ok := centreIn(t, near, s.centre)["distance_km"].(float64)
	if !ok || km < 150 || km > 300 || near["near"] != "Mbarara" {
		t.Errorf("the distance from Mbarara to Wakiso: %v %v", km, near["near"])
	}
}

func TestACentreListKnowsWhatTheLearnerSavedAndTheirOwnApplication(t *testing.T) {
	s := newWorld(t)
	s.requirement(t)
	if code, res := s.offer(t, s.centre, s.registrar, 1); code != http.StatusOK {
		t.Fatalf("offer: %d %v", code, res)
	}
	ctx := context.Background()
	if _, err := s.w.Pool.Exec(ctx, `INSERT INTO network_saves (user_id, school_id) VALUES ($1, $2)`, s.learner, s.centre); err != nil {
		t.Fatalf("save: %v", err)
	}
	app := id(s.draft(t, s.learner)["id"])
	if _, err := s.w.Pool.Exec(ctx, `UPDATE exam_registration_applications SET status = 'accepted' WHERE id = $1`, app); err != nil {
		t.Fatalf("accept: %v", err)
	}
	mine := s.centresOf(t, s.learner, "")
	c := centreIn(t, mine, s.centre)
	if c["saved"] != true || c["availability"] != "full" || id(c["places_left"]) != 0 {
		t.Errorf("saved, and full once its one place is taken: %v", c)
	}
	if a, _ := mine["application"].(map[string]any); a == nil || id(a["id"]) != app || a["school_name"] == "" {
		t.Errorf("the learner's own application for the sitting: %v", mine["application"])
	}
	other := s.centresOf(t, s.second, "")
	if centreIn(t, other, s.centre)["saved"] != false || other["application"] != nil {
		t.Errorf("another learner sees neither: %v", other)
	}
	if _, err := s.w.Pool.Exec(ctx, `UPDATE exam_centre_offers SET register_by = current_date - 1 WHERE school_id = $1`, s.centre); err != nil {
		t.Fatalf("closing day: %v", err)
	}
	if c := centreIn(t, s.centresOf(t, s.second, ""), s.centre); c["availability"] != "closed" {
		t.Errorf("closed after its last day: %v", c["availability"])
	}
}
