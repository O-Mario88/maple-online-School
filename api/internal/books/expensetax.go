package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// A bill's tax evidence and treatment (Edwin, 12 Dec 2026 18:34Z; the audit and tax spec, section 6): the supplier's
// TIN, the EFRIS e-invoice number and whether the supplier must issue one, and the treatment, which an admin other
// than the bill's recorder confirms. The corporate tax bridge adds back what tax doesn't deduct.

var (
	tinPattern = regexp.MustCompile(`^[0-9]{10}$`)
	fdnPattern = regexp.MustCompile(`^[A-Za-z0-9-]{6,40}$`)
)

type BillTax struct {
	Treatment   string     `json:"treatment"`
	Withholding string     `json:"withholding"`
	VATSupplier bool       `json:"supplier_vat_registered"`
	SupplierTIN string     `json:"supplier_tin"`
	EFRISFDN    string     `json:"efris_fdn"`
	EFRISBound  bool       `json:"efris_bound"`
	Note        string     `json:"note"`
	Deductible  bool       `json:"deductible"`
	Reason      string     `json:"reason,omitempty"`
	ReviewedBy  *string    `json:"reviewed_by"`
	ReviewedAt  *time.Time `json:"reviewed_at"`
}

type billTaxIn struct {
	Treatment   string `json:"treatment"`
	Withholding string `json:"withholding"`
	VATSupplier bool   `json:"supplier_vat_registered"`
	SupplierTIN string `json:"supplier_tin"`
	EFRISFDN    string `json:"efris_fdn"`
	EFRISBound  bool   `json:"efris_bound"`
	Note        string `json:"note"`
}

func (in billTaxIn) check() string {
	switch {
	case !ledger.BillTreatments[in.Treatment]:
		return "Choose one of the tax treatments."
	case in.SupplierTIN != "" && !tinPattern.MatchString(in.SupplierTIN):
		return "A supplier's TIN is 10 digits."
	case in.EFRISFDN != "" && !fdnPattern.MatchString(in.EFRISFDN):
		return "Give the EFRIS fiscal document number as printed on the e-invoice."
	case len(in.Note) > maxReason:
		return "Keep the note under 300 characters."
	case !withholdingClasses[in.Withholding]:
		return "Say whom the bill pays: a resident person or company, a non-resident, a URA-exempt supplier, or none for goods."
	case (in.Withholding == ledger.TaxResident || in.Withholding == ledger.TaxResidentCompany) && in.SupplierTIN == "":
		return "A resident's withholding needs their TIN."
	case in.Withholding == ledger.TaxExempt && (in.SupplierTIN == "" || in.Note == ""):
		return "An exempt supplier needs their TIN and, in the note, URA's exemption certificate and its expiry."
	case in.VATSupplier && in.Withholding != "" && in.Withholding != ledger.TaxResidentCompany:
		return "Only a company registers for VAT."
	}
	return ""
}

// withholdingClasses are whom a bill pays, for withholding: "" is goods or a payment that carries none.
var withholdingClasses = map[string]bool{"": true, ledger.TaxResident: true, ledger.TaxResidentCompany: true, ledger.TaxNonResident: true, ledger.TaxExempt: true}

// billWHT is the withholding on paying a bill of amount (the audit and tax spec, section 6.1): the teachers' rules
// on the bill's reviewed class, on the VAT-exclusive amount for a VAT-registered company.
func billWHT(p ledger.Policy, class, tin string, vat bool, amount int64) ledger.WHT {
	if class == "" {
		return ledger.WHT{Base: amount, Account: ledger.WithholdingTax}
	}
	profile := ledger.TaxProfile{Class: class, TIN: tin, VATRegistered: vat}
	if class == ledger.TaxNonResident {
		profile.RateBP = ledger.NonResidentWHTBP
	}
	// A bill's resident rate is 6% whatever its amount (Edwin, 12 Dec 2026: no threshold).
	p.WHTThresholdUGX = 0
	return p.WHTFor(profile, amount)
}

// postBill posts a paid bill: the expense, what the bank sent, and the withholding with its WHT ledger row.
func (h *Handler) postBill(ctx context.Context, tx pgx.Tx, x row, method string) error {
	var class, tin string
	var vat bool
	if err := tx.QueryRow(ctx, `SELECT withholding, supplier_tin, supplier_vat_registered FROM maple_expenses WHERE id = $1`, x.id).
		Scan(&class, &tin, &vat); err != nil {
		return fmt.Errorf("the bill's withholding: %w", err)
	}
	day := h.today()
	p, err := ledger.PolicyAt(ctx, tx, day)
	if err != nil {
		return err
	}
	wht := billWHT(p, class, tin, vat, x.amount)
	e, err := ledger.MapleExpense("expense:"+x.ref, day, x.ref, x.category, x.amount, method, wht)
	if err != nil {
		return err
	}
	if _, err := ledger.Post(ctx, tx, e); err != nil {
		return fmt.Errorf("ledger %s: %w", e.Key, err)
	}
	if wht.Amount == 0 {
		return nil
	}
	return ledger.RecordWHT(ctx, tx, ledger.WHTRecord{Key: e.Key, ExpenseRef: x.ref, Payee: x.vendor, PaidOn: day,
		Profile: ledger.TaxProfile{Class: class, TIN: tin}, Gross: x.amount, WHT: wht})
}

func (h *Handler) mountExpenseTax(r chi.Router) {
	r.Get(expensesPath+"{ref}/tax/", h.expenseTax)
	r.Post(expensesPath+"{ref}/tax/", h.reviewExpenseTax)
}

func billTaxOf(ctx context.Context, tx pgx.Tx, ref string) (BillTax, error) {
	var t BillTax
	var amount int64
	err := tx.QueryRow(ctx, `SELECT x.tax_treatment, x.withholding, x.supplier_vat_registered, x.supplier_tin, x.efris_fdn, x.efris_bound, x.tax_note, x.amount_ugx,
			NULLIF(COALESCE(NULLIF(u.full_name, ''), u.email), ''), x.tax_reviewed_at
		FROM maple_expenses x LEFT JOIN accounts_user u ON u.id = x.tax_reviewed_by WHERE x.ref = $1`, ref).
		Scan(&t.Treatment, &t.Withholding, &t.VATSupplier, &t.SupplierTIN, &t.EFRISFDN, &t.EFRISBound, &t.Note, &amount, &t.ReviewedBy, &t.ReviewedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return t, refused{status: http.StatusNotFound, code: "not_found", detail: "No such bill."}
	}
	t.Deductible, t.Reason = ledger.BillDeductibility(t.Treatment, t.SupplierTIN, t.EFRISFDN, t.EFRISBound, amount)
	return t, err
}

func (h *Handler) expenseTax(w http.ResponseWriter, r *http.Request) {
	var out BillTax
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) (err error) {
		out, err = billTaxOf(r.Context(), tx, chi.URLParam(r, "ref"))
		return err
	})
	if err != nil {
		fail(w, "read a bill's tax", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"tax": out})
}

// reviewExpenseTax records a bill's tax evidence and treatment; the bill's recorder can't review it.
func (h *Handler) reviewExpenseTax(w http.ResponseWriter, r *http.Request) {
	var in billTaxIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the bill's tax treatment.")
		return
	}
	in.SupplierTIN, in.EFRISFDN, in.Note = strings.TrimSpace(in.SupplierTIN), strings.TrimSpace(in.EFRISFDN), strings.TrimSpace(in.Note)
	if msg := in.check(); msg != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
		return
	}
	ref, me := chi.URLParam(r, "ref"), identity.UserFrom(r.Context()).ID
	var out BillTax
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var id int64
		var own, paid bool
		var class string
		var vat bool
		err := tx.QueryRow(r.Context(), `SELECT x.id, EXISTS (SELECT 1 FROM maple_expense_steps s
				WHERE s.expense_id = x.id AND s.action = 'recorded' AND s.by_user_id = $2), x.status = 'paid', x.withholding, x.supplier_vat_registered
			FROM maple_expenses x WHERE x.ref = $1 FOR UPDATE`, ref, me).Scan(&id, &own, &paid, &class, &vat)
		if errors.Is(err, pgx.ErrNoRows) {
			return refused{status: http.StatusNotFound, code: "not_found", detail: "No such bill."}
		}
		if err != nil {
			return err
		}
		if own {
			return conflict("own_expense", "The person who recorded a bill cannot review its tax treatment.")
		}
		// What was withheld when the bill was paid is on the WHT return: it stays as it was paid.
		if paid && (class != in.Withholding || vat != in.VATSupplier) {
			return conflict("withheld", "This bill is paid: whom it paid and its withholding stay as they were paid.")
		}
		if _, err := tx.Exec(r.Context(), `UPDATE maple_expenses SET tax_treatment = $2, supplier_tin = $3, efris_fdn = $4,
				efris_bound = $5, tax_note = $6, tax_reviewed_by = $7, tax_reviewed_at = now(), withholding = $8,
				supplier_vat_registered = $9 WHERE id = $1`,
			id, in.Treatment, in.SupplierTIN, in.EFRISFDN, in.EFRISBound, in.Note, me, in.Withholding, in.VATSupplier); err != nil {
			return err
		}
		out, err = billTaxOf(r.Context(), tx, ref)
		return err
	})
	if err != nil {
		fail(w, "review a bill's tax", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"tax": out})
}
