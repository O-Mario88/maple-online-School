package finance

import (
	"context"
	"net/http"
	"testing"
)

// A fee item says who pays it (every learner, boarders or day scholars) and, without a class level, whether it is
// for every primary or every secondary class; the Fees & Finance page shows both.
func TestFeeItemsSayWhoTheyApplyTo(t *testing.T) {
	s := newSchool(t)
	post := func(body map[string]any) (int, map[string]any) {
		body["school"], body["currency"], body["term"] = s.id, "UGX", s.term
		return s.w.Call(s.bursar, http.MethodPost, "/api/v1/finance/fee-items/", body)
	}
	code, boarding := post(map[string]any{"name": "Boarding Fee", "amount_minor": 1200000, "applies_to": "boarding"})
	if code != http.StatusCreated || boarding["applies_to"] != "boarding" || boarding["grade_group"] != nil {
		t.Fatalf("boarding fee: %d %v", code, boarding)
	}
	code, ict := post(map[string]any{"name": "ICT Fee", "amount_minor": 250000, "grade_group": "Secondary"})
	if code != http.StatusCreated || ict["applies_to"] != "all" || ict["grade_group"] != "Secondary" {
		t.Fatalf("a secondary fee for every learner: %d %v", code, ict)
	}
	for name, body := range map[string]map[string]any{
		"an audience Maple doesn't know": {"name": "Bus", "amount_minor": 1000, "applies_to": "drivers"},
		"a group that isn't one":         {"name": "Bus", "amount_minor": 1000, "grade_group": "Nursery"},
	} {
		if code, res := post(body); code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d %v", name, code, res)
		}
	}
	_, page := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/fee-items/?school="+itoa(s.id), nil)
	results, _ := page["results"].([]any)
	if len(results) != 2 || results[0].(map[string]any)["applies_to"] != "boarding" || results[1].(map[string]any)["grade_group"] != "Secondary" {
		t.Errorf("the list says the same: %v", page)
	}
}

// The term's figures from before the school's records reach the people who run its fees, for that term and that
// page only; the page adds them to what the records count.
func TestFeesBroughtForwardFiguresAreTheTermsOwn(t *testing.T) {
	s := newSchool(t)
	ctx := context.Background()
	var other int64
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES (current_date - 200, current_date - 120, false, $1, 'Term 2') RETURNING id`, s.id).Scan(&other); err != nil {
		t.Fatal(err)
	}
	for _, row := range []struct {
		page, measure string
		term, amount  int64
	}{
		{"fees", "collected", s.term, 182540000},
		{"fees", "status:arrears", s.term, 202},
		{"fees", "trend:collected:jul", s.term, 18000000},
		{"fees", "collected", other, 5},
		{"admissions", "inquiries", s.term, 300},
	} {
		if _, err := s.w.Pool.Exec(ctx, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount) VALUES ($1, $2, $3, $4, $5)`,
			s.id, row.page, row.measure, row.term, row.amount); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() { _, _ = s.w.Pool.Exec(ctx, `DELETE FROM school_brought_forward WHERE school_id = $1`, s.id) })

	url := "/api/v1/finance/brought-forward/?school=" + itoa(s.id) + "&term=" + itoa(s.term)
	code, res := s.w.Call(s.bursar, http.MethodGet, url, nil)
	figures, _ := res["figures"].(map[string]any)
	if code != http.StatusOK || res["term"] != float64(s.term) || len(figures) != 3 ||
		figures["collected"] != float64(182540000) || figures["status:arrears"] != float64(202) || figures["trend:collected:jul"] != float64(18000000) {
		t.Fatalf("the term's fees figures: %d %v", code, res)
	}
	if code, res := s.w.Call(s.teacher, http.MethodGet, url, nil); code != http.StatusForbidden {
		t.Errorf("a subject teacher doesn't run fees: %d %v", code, res)
	}
	if code, res := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/brought-forward/?school="+itoa(s.id), nil); code != http.StatusBadRequest {
		t.Errorf("a term is needed: %d %v", code, res)
	}
	stranger := s.w.Term(s.w.School("Another School"))
	if code, res := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/brought-forward/?school="+itoa(s.id)+"&term="+itoa(stranger), nil); code != http.StatusBadRequest {
		t.Errorf("another school's term: %d %v", code, res)
	}
}
