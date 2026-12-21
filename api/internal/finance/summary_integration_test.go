package finance

import (
	"context"
	"net/http"
	"testing"
)

// A school's fee totals are one set of figures wherever they are shown: those Fees & Finance opens on, which are the
// active term's invoices with what the school brought forward for that term (audit finding F-012).
func TestTheFeesSummaryIsTheActiveTermsWithWhatWasBroughtForward(t *testing.T) {
	s := newSchool(t)
	ctx := context.Background()
	invoice := s.billed(t)
	if code, res := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{"invoice": invoice, "amount_minor": 50000, "method": "bank"},
		map[string]string{"Idempotency-Key": "summary-1"}); code != http.StatusCreated {
		t.Fatalf("payment: %d %v", code, res)
	}
	var earlier int64
	if err := s.w.Pool.QueryRow(ctx, `INSERT INTO scheduling_academicterm (start_date, end_date, is_active, institution_id, name)
		VALUES (current_date - 200, current_date - 120, false, $1, 'Term 2') RETURNING id`, s.id).Scan(&earlier); err != nil {
		t.Fatal(err)
	}
	if _, err := s.w.Pool.Exec(ctx, `UPDATE scheduling_academicterm SET is_active = (id = $2) WHERE institution_id = $1`, s.id, s.term); err != nil {
		t.Fatal(err)
	}
	for measure, amount := range map[string]int64{"billed": 7000000, "collected": 5000000, "outstanding": 1500000} {
		if _, err := s.w.Pool.Exec(ctx, `INSERT INTO school_brought_forward (school_id, page, measure, term_id, amount)
			VALUES ($1, 'fees', $2, $3, $4), ($1, 'fees', $2, $5, 11)`, s.id, measure, s.term, amount, earlier); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() { _, _ = s.w.Pool.Exec(ctx, `DELETE FROM school_brought_forward WHERE school_id = $1`, s.id) })

	expect := func(name, query string, term int64, billed, collected, outstanding float64) {
		t.Helper()
		code, sum := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/summary/?school="+itoa(s.id)+query, nil)
		if code != http.StatusOK || sum["term"] != float64(term) || sum["currency"] != "UGX" || sum["billed_minor"] != billed ||
			sum["collected_minor"] != collected || sum["outstanding_minor"] != outstanding {
			t.Errorf("%s: %d %v", name, code, sum)
		}
	}
	// Two learners are billed 650,000 each, and one has paid 50,000.
	expect("the active term", "", s.term, 8300000, 5050000, 2750000)
	expect("another term by name", "&term="+itoa(earlier), earlier, 11, 11, 11)

	// The figures from before the records are in the school's own currency.
	_, dollars := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/summary/?school="+itoa(s.id)+"&currency=USD", nil)
	if dollars["billed_minor"] != float64(0) || dollars["collected_minor"] != float64(0) || dollars["outstanding_minor"] != float64(0) {
		t.Errorf("nothing was billed in dollars: %v", dollars)
	}
	stranger := s.w.Term(s.w.School("Another School"))
	for _, bad := range []string{"&term=" + itoa(stranger), "&term=soon"} {
		if code, res := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/summary/?school="+itoa(s.id)+bad, nil); code != http.StatusBadRequest {
			t.Errorf("%s: want 400, got %d %v", bad, code, res)
		}
	}
}

// A school that bills in shillings of another country sees its totals without asking for the currency.
func TestTheFeesSummaryUsesTheCurrencyTheSchoolBillsIn(t *testing.T) {
	s := newSchool(t)
	s.billed(t)
	if _, err := s.w.Pool.Exec(context.Background(), `UPDATE fin_invoices SET currency = 'KES' WHERE school_id = $1`, s.id); err != nil {
		t.Fatal(err)
	}
	if _, sum := s.w.Call(s.bursar, http.MethodGet, "/api/v1/finance/summary/?school="+itoa(s.id), nil); sum["currency"] != "KES" || sum["billed_minor"] != float64(1300000) {
		t.Errorf("the school bills in KES: %v", sum)
	}
}
