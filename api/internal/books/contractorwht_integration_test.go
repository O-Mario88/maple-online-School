package books_test

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// A bill for a person's services is paid less the withholding tax Maple owes URA (the audit and tax spec, section
// 6.1; Edwin, 13 Dec 2026): 6% of the VAT-exclusive amount for a resident, 15% final for a non-resident, nothing for a
// supplier on URA's exemption list. A second admin sets it with the bill's tax review; the payment posts Dr the
// expense, Cr 1000 the net, Cr 2300 or 2305 the tax, and the bill joins the month's WHT return.
func TestAContractorsBillIsPaidLessItsWithholding(t *testing.T) {
	w := world(t)
	recorder, reviewer := w.Person("admin", "", 0), w.Person("admin", "", 0)
	cleanUp(t, w, recorder)
	cases := []struct {
		name    string
		amount  int
		review  map[string]any
		wht     int64
		account string
		rate    int64
	}{
		{"a resident tutor", 1_000_000, map[string]any{"withholding": ledger.TaxResident, "supplier_tin": "1000123456"}, 60_000, ledger.WithholdingTax, 600},
		{"a VAT-registered agency", 1_180_000, map[string]any{"withholding": ledger.TaxResidentCompany, "supplier_tin": "1000654321", "supplier_vat_registered": true}, 60_000, ledger.WithholdingTax, 600},
		{"a non-resident designer", 2_000_000, map[string]any{"withholding": ledger.TaxNonResident}, 300_000, ledger.WithholdingNonResident, 1500},
		{"an exempt supplier", 800_000, map[string]any{"withholding": ledger.TaxExempt, "supplier_tin": "1000111222", "note": "URA WHT exemption certificate 2026/0412, to 30 June 2027"}, 0, "", 0},
	}
	for _, c := range cases {
		b := bill(c.amount, true)
		b["category"], b["vendor"] = "Contractors & Services", c.name
		ref := fmt.Sprint(record(t, w, recorder, b)["ref"])
		path := expensesPath + ref + "/"
		body := map[string]any{"treatment": "deductible"}
		for k, v := range c.review {
			body[k] = v
		}
		if code, out := w.Call(reviewer, http.MethodPost, path+"tax/", body); code != http.StatusOK {
			t.Fatalf("%s: the review: %d %v", c.name, code, out)
		}
		if code, out := w.Call(reviewer, http.MethodPost, path+"approve/", nil); code != http.StatusOK {
			t.Fatalf("%s: approving: %d %v", c.name, code, out)
		}
		if code, out := w.Call(reviewer, http.MethodPost, path+"pay/", map[string]any{"method": "Bank Transfer"}); code != http.StatusOK {
			t.Fatalf("%s: paying: %d %v", c.name, code, out)
		}
		got := entryAmounts(t, w, "expense:"+ref)
		if got[ledger.ContractorsExpense] != int64(c.amount) || got[ledger.OperatingBank] != -int64(c.amount)+c.wht ||
			(c.wht > 0 && got[c.account] != -c.wht) || (c.wht == 0 && len(got) != 2) {
			t.Errorf("%s: the payment: %v", c.name, got)
		}
		var payee string
		var rate, wht int64
		err := w.Pool.QueryRow(t.Context(), `SELECT payee_name, rate_bp, wht_ugx FROM wht_ledgers WHERE expense_ref = $1`, ref).Scan(&payee, &rate, &wht)
		if c.wht == 0 {
			if err == nil {
				t.Errorf("%s: an exempt supplier's bill joins the WHT return", c.name)
			}
			continue
		}
		if err != nil || payee != c.name || rate != c.rate || wht != c.wht {
			t.Errorf("%s: its WHT ledger row: %q %d %d %v", c.name, payee, rate, wht, err)
		}
		// Once paid, what was withheld can't be reviewed away.
		if code, out := w.Call(reviewer, http.MethodPost, path+"tax/", map[string]any{"treatment": "deductible"}); code != http.StatusConflict || out["code"] != "withheld" {
			t.Errorf("%s: changing the withholding of a paid bill: %d %v", c.name, code, out)
		}
	}

	// A resident needs their TIN, an exemption names its certificate, and only an agency registers for VAT.
	ref := fmt.Sprint(record(t, w, recorder, bill(900_000, true))["ref"])
	for _, bad := range []map[string]any{
		{"treatment": "deductible", "withholding": ledger.TaxResident},
		{"treatment": "deductible", "withholding": ledger.TaxExempt, "supplier_tin": "1000111222"},
		{"treatment": "deductible", "withholding": "SOMETIMES"},
		{"treatment": "deductible", "supplier_vat_registered": true, "withholding": ledger.TaxResident, "supplier_tin": "1000123456"},
	} {
		if code, out := w.Call(reviewer, http.MethodPost, expensesPath+ref+"/tax/", bad); code != http.StatusBadRequest {
			t.Errorf("%v: %d %v", bad, code, out)
		}
	}
}
