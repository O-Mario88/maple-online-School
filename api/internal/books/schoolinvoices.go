package books

// A school's own view of the invoices Maple raised for its plan (the school admin's Subscription & Billing page):
// the list, each invoice's PDF and a payment link. Only the school's leaders and registrar open them, and only the
// invoices raised for that school.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const schoolInvoicesPath = "/api/v1/schools/{school}/subscription/invoices/"

// SchoolInvoice is one of Maple's invoices as the school sees it.
type SchoolInvoice struct {
	Number     string `json:"number"`
	Period     string `json:"period"`
	AmountUGX  int64  `json:"amount_ugx"`
	BalanceUGX int64  `json:"balance_ugx"`
	Status     string `json:"status"`
	IssuedOn   string `json:"issued_on"`
	DueOn      string `json:"due_on"`
}

// SchoolInvoices are the issued invoices Maple raised for a school, newest first.
func SchoolInvoices(ctx context.Context, db dbgen.DBTX, school int64, today time.Time) ([]SchoolInvoice, error) {
	rows, err := db.Query(ctx, `SELECT id, number, kind, customer, place, description, contact, notes, issued_on, due_on, draft,
			discount_minor, tax_pct, learner_age, guardian, currency, ugx_rate::float8, recurring, terms, period
		FROM maple_invoices WHERE school_id = $1 AND NOT draft ORDER BY issued_on DESC, number DESC LIMIT 200`, school)
	if err != nil {
		return nil, fmt.Errorf("school invoices: %w", err)
	}
	var list []dbgen.MapleInvoicesRow
	periods := map[string]string{}
	for rows.Next() {
		var x dbgen.MapleInvoicesRow
		var period string
		if err := rows.Scan(&x.ID, &x.Number, &x.Kind, &x.Customer, &x.Place, &x.Description, &x.Contact, &x.Notes, &x.IssuedOn,
			&x.DueOn, &x.Draft, &x.DiscountMinor, &x.TaxPct, &x.LearnerAge, &x.Guardian, &x.Currency, &x.UgxRate, &x.Recurring,
			&x.Terms, &period); err != nil {
			rows.Close()
			return nil, fmt.Errorf("school invoice: %w", err)
		}
		list = append(list, x)
		periods[x.Number] = period
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("school invoices: %w", err)
	}
	full, err := assemble(ctx, dbgen.New(db), list, today)
	if err != nil {
		return nil, err
	}
	out := make([]SchoolInvoice, len(full))
	for n, i := range full {
		out[n] = SchoolInvoice{Number: i.Number, Period: periods[i.Number], AmountUGX: i.Totals.TotalUGX, BalanceUGX: i.Totals.BalanceUGX,
			Status: i.Status, IssuedOn: i.IssuedOn, DueOn: i.DueOn}
	}
	return out, nil
}

func (h *Handler) mountSchoolInvoices(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, noStore)
		r.Get(schoolInvoicesPath+"{number}/pdf/", h.schoolInvoicePDF)
		r.Post(schoolInvoicesPath+"{number}/link/", h.schoolInvoiceLink)
	})
}

var errNotSchoolBilling = refused{status: http.StatusForbidden, code: "permission_denied",
	detail: "Only the school's leaders and registrar see its invoices from Maple."}

// schoolInvoice is the number in the path, once the caller is known to run the school's billing and the invoice to be the
// school's. It reads before the transaction that locks the invoice begins, so a request never holds two connections.
func (h *Handler) schoolInvoice(ctx context.Context, r *http.Request) (string, error) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil || school <= 0 {
		return "", errNoInvoice
	}
	var allowed bool
	if err := h.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
			WHERE user_id = $1 AND institution_id = $2 AND status = 'active' AND role = ANY($3))`,
		identity.UserFrom(ctx).ID, school, roles.Admissions).Scan(&allowed); err != nil {
		return "", err
	}
	if !allowed {
		return "", errNotSchoolBilling
	}
	number := chi.URLParam(r, "number")
	var mine bool
	err = h.pool.QueryRow(ctx, `SELECT true FROM maple_invoices WHERE number = $1 AND school_id = $2 AND NOT draft`, number, school).Scan(&mine)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errNoInvoice
	}
	if err != nil {
		return "", err
	}
	return number, nil
}

func (h *Handler) schoolInvoicePDF(w http.ResponseWriter, r *http.Request) {
	var i Invoice
	number, err := h.schoolInvoice(r.Context(), r)
	if err == nil {
		err = h.inTx(r.Context(), func(q *dbgen.Queries) (err error) {
			_, i, err = h.lockedInvoice(r.Context(), q, number)
			return err
		})
	}
	if err != nil {
		fail(w, "school invoice pdf", err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="`+i.Number+`.pdf"`)
	_, _ = w.Write(invoiceDocument(i))
}

// schoolInvoiceLink makes a payment link for one of the school's unpaid invoices, so whoever pays can pay it now.
func (h *Handler) schoolInvoiceLink(w http.ResponseWriter, r *http.Request) {
	me := identity.UserFrom(r.Context()).ID
	var token string
	var expires time.Time
	number, err := h.schoolInvoice(r.Context(), r)
	if err != nil {
		fail(w, "school payment link", err)
		return
	}
	err = h.inTx(r.Context(), func(q *dbgen.Queries) error {
		id, i, err := h.lockedInvoice(r.Context(), q, number)
		if err != nil {
			return err
		}
		if err := owing(i, "paying"); err != nil {
			return err
		}
		if token, expires, err = issueLink(r.Context(), q, id, me, h.now()); err != nil {
			return err
		}
		return invoiceEvent(r.Context(), q, id, me, "link", "Payment link opened by the school, open until "+expires.In(eat).Format(dayMonth))
	})
	if err != nil {
		fail(w, "school payment link", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"path": "/pay/" + token, "url": h.linkURL(token), "expires_at": expires})
}
