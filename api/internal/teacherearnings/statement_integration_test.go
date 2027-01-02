package teacherearnings

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// The Tax Statements card's Download PDF: a teacher's year of earnings and payouts, each payout with what was kept
// back as withholding tax for URA and what the teacher was sent.
func TestATeachersTaxStatementShowsTheWithholdingOnTheirPayouts(t *testing.T) {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(w.Pool, w.Auth.RequireUser).Mount(r)
	w.Router = r
	teacher := w.Person("teacher", "", 0)
	ctx := context.Background()
	now := testkit.UgandaNow()
	key := fmt.Sprintf("test-statement-payout:%d", teacher)
	buyout := fmt.Sprintf("test-statement-buyout:%d", teacher)
	t.Cleanup(func() {
		_ = pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
			_, _ = tx.Exec(ctx, `SELECT set_config('maple.ledger_purge', 'on', true)`)
			for _, k := range []string{key, buyout} {
				_, _ = tx.Exec(ctx, `DELETE FROM wht_ledgers WHERE entry_key = $1`, k)
				_, _ = tx.Exec(ctx, `DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE idempotency_key = $1)`, k)
				_, _ = tx.Exec(ctx, `DELETE FROM journal_entries WHERE idempotency_key = $1`, k)
			}
			return nil
		})
		_, _ = w.Pool.Exec(ctx, `DELETE FROM teacher_earning_records WHERE teacher_id = $1`, teacher)
	})
	if _, err := w.Pool.Exec(ctx, `INSERT INTO teacher_earning_records (teacher_id, source_type, description, amount_minor, status)
		VALUES ($1, 'byos_class', 'Physics', 2000000, 'completed')`, teacher); err != nil {
		t.Fatal(err)
	}
	bringForward(t, w, teacher)
	// A UGX 1,500,000 payout to a resident: 6% of it is withheld, and the teacher is sent the rest.
	if err := pgx.BeginFunc(ctx, w.Pool, func(tx pgx.Tx) error {
		p, err := ledger.PolicyAt(ctx, tx, now)
		if err != nil {
			return err
		}
		profile := ledger.TaxProfile{Class: ledger.TaxResident, TIN: "1000000001", RateBP: 600}
		wht := p.WHTFor(profile, 1_500_000)
		if _, err := ledger.Post(ctx, tx, p.TeacherPayout(key, now, teacher, 1_500_000, ledger.MobileMoneyClearing, wht)); err != nil {
			return err
		}
		if err := ledger.RecordWHT(ctx, tx, ledger.WHTRecord{Key: key, Teacher: teacher, PaidOn: now, Profile: profile, Gross: 1_500_000, WHT: wht}); err != nil {
			return err
		}
		// A work-for-hire buyout of their lessons (phase 27h): UGX 700,000, 42,000 withheld.
		if _, err := ledger.Post(ctx, tx, p.VideoBuyout(buyout, now, teacher, 700_000, ledger.OperatingBank, p.WHTFor(profile, 700_000))); err != nil {
			return err
		}
		// Remitted to URA under its PRN (phase 27g), so the teacher can claim the credit.
		if _, err := tx.Exec(ctx, `UPDATE wht_ledgers SET locked_at = now() WHERE entry_key = $1`, key); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `UPDATE wht_ledgers SET ura_prn = 'PRN-TEST-0042', remitted_at = now() WHERE entry_key = $1`, key)
		return err
	}); err != nil {
		t.Fatal(err)
	}

	get := func(path string) (int, string) {
		return w.Raw(teacher, httptest.NewRequest(http.MethodGet, path, nil))
	}
	code, pdf := get(fmt.Sprintf("/api/v1/teacher/earnings/statement/?year=%d", now.Year()))
	if code != http.StatusOK || !strings.HasPrefix(pdf, "%PDF-") {
		t.Fatalf("the statement: %d %.80s", code, pdf)
	}
	for _, want := range []string{"Tax Statement", fmt.Sprint(now.Year()), "Withholding tax", "1,500,000", "90,000", "1,410,000", "2,000,000", "URA PRN", "PRN-TEST-0042", "Work-for-hire lesson buyouts", "700,000", "42,000", "658,000"} {
		if !strings.Contains(pdf, want) {
			t.Errorf("the statement shows %q", want)
		}
	}
	if code, _ := get("/api/v1/teacher/earnings/statement/?year=nineteen"); code != http.StatusBadRequest {
		t.Errorf("a year that isn't one: %d", code)
	}
}
