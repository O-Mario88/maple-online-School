package schoolbooks

// A school's suppliers (spec part G §37): who it buys from, their contacts and payment terms, what it owes each one,
// each supplier's statement, and the payables ageing.

import (
	"errors"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	maxSupplierName = 200
	maxContact      = 200
	maxPhone        = 40
	maxEmail        = 200
	maxAddress      = 500
	maxTermsDays    = 365
)

type supplierOut struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	Contact      string `json:"contact"`
	Phone        string `json:"phone"`
	Email        string `json:"email"`
	Address      string `json:"address"`
	TermsDays    int32  `json:"terms_days"`
	Status       string `json:"status"`
	Bills        int32  `json:"bills"`
	BalanceMinor int64  `json:"balance_minor"`
}

type supplierIn struct {
	Name      string `json:"name"`
	Contact   string `json:"contact"`
	Phone     string `json:"phone"`
	Email     string `json:"email"`
	Address   string `json:"address"`
	TermsDays int32  `json:"terms_days"`
	Status    string `json:"status"`
}

// checkSupplier tidies a supplier to keep and answers what is wrong with it, or "".
func checkSupplier(in *supplierIn) string {
	for _, f := range []*string{&in.Name, &in.Contact, &in.Phone, &in.Email, &in.Address, &in.Status} {
		*f = strings.TrimSpace(*f)
	}
	if in.Status == "" {
		in.Status = "active"
	}
	switch {
	case in.Name == "" || len([]rune(in.Name)) > maxSupplierName:
		return "Name the supplier, in at most 200 characters."
	case len([]rune(in.Contact)) > maxContact || len([]rune(in.Phone)) > maxPhone || len([]rune(in.Address)) > maxAddress:
		return "Keep the contact to 200 characters, the phone to 40 and the address to 500."
	case in.Email != "" && (len(in.Email) > maxEmail || !validEmail(in.Email)):
		return "Give the supplier's email as name@example.com, or leave it out."
	case in.TermsDays < 0 || in.TermsDays > maxTermsDays:
		return "Payment terms run from 0 to 365 days."
	case in.Status != "active" && in.Status != "inactive":
		return "A supplier is active or inactive."
	}
	return ""
}

func validEmail(s string) bool {
	a, err := mail.ParseAddress(s)
	return err == nil && a.Address == s
}

func (h *Handler) loadSuppliers(r *http.Request, school int64) ([]supplierOut, error) {
	rows, err := h.q.SchoolSuppliers(r.Context(), school)
	if err != nil {
		return nil, err
	}
	out := make([]supplierOut, 0, len(rows))
	for _, s := range rows {
		out = append(out, supplierOut{
			ID: s.ID, Name: s.Name, Contact: s.Contact, Phone: s.Phone, Email: s.Email, Address: s.Address,
			TermsDays: s.TermsDays, Status: s.Status, Bills: s.Bills, BalanceMinor: s.BalanceMinor,
		})
	}
	return out, nil
}

// suppliers answers GET books/suppliers/: every supplier, by name, with what the school owes it.
func (h *Handler) suppliers(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	list, err := h.loadSuppliers(r, school)
	if err != nil {
		serverError(w, "suppliers", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

func (h *Handler) writeSupplier(w http.ResponseWriter, r *http.Request, school, id int64, status int) {
	list, err := h.loadSuppliers(r, school)
	if err != nil {
		serverError(w, "suppliers", err)
		return
	}
	for _, s := range list {
		if s.ID == id {
			httpx.WriteJSON(w, status, s)
			return
		}
	}
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func (h *Handler) supplier(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	h.writeSupplier(w, r, school, id, http.StatusOK)
}

func (h *Handler) createSupplier(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Create)
	if !ok {
		return
	}
	var in supplierIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the supplier's name, contact details and payment terms.")
		return
	}
	if problem := checkSupplier(&in); problem != "" {
		badRequest(w, problem)
		return
	}
	id, err := h.q.CreateSupplier(r.Context(), dbgen.CreateSupplierParams{
		SchoolID: school, Name: in.Name, Contact: in.Contact, Phone: in.Phone, Email: in.Email, Address: in.Address,
		TermsDays: in.TermsDays, CreatedBy: actor(r),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		conflict(w, "The school already has a supplier called "+in.Name+".")
		return
	}
	if err != nil {
		serverError(w, "create supplier", err)
		return
	}
	h.record(r, school, "supplier_created", "supplier", id, in.Name, nil, in)
	h.writeSupplier(w, r, school, id, http.StatusCreated)
}

// editSupplier answers PATCH books/suppliers/{id}/: the fields sent replace the supplier's, the rest stay.
func (h *Handler) editSupplier(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Edit)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	ctx := r.Context()
	was, err := h.q.SchoolSupplier(ctx, dbgen.SchoolSupplierParams{SchoolID: school, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "supplier", err)
		return
	}
	before := supplierIn{Name: was.Name, Contact: was.Contact, Phone: was.Phone, Email: was.Email, Address: was.Address, TermsDays: was.TermsDays, Status: was.Status}
	in := before
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send the supplier's details to change.")
		return
	}
	if problem := checkSupplier(&in); problem != "" {
		badRequest(w, problem)
		return
	}
	n, err := h.q.UpdateSupplier(ctx, dbgen.UpdateSupplierParams{
		SchoolID: school, ID: id, Name: in.Name, Contact: in.Contact, Phone: in.Phone, Email: in.Email, Address: in.Address,
		TermsDays: in.TermsDays, Status: in.Status,
	})
	if err != nil {
		serverError(w, "edit supplier", err)
		return
	}
	if n == 0 {
		conflict(w, "The school already has a supplier called "+in.Name+".")
		return
	}
	h.record(r, school, "supplier_changed", "supplier", id, in.Name, before, in)
	h.writeSupplier(w, r, school, id, http.StatusOK)
}

type statementLine struct {
	Date         string `json:"date"`
	Kind         string `json:"kind"`
	Reference    string `json:"reference"`
	Description  string `json:"description"`
	ChargeMinor  int64  `json:"charge_minor"`
	PaidMinor    int64  `json:"paid_minor"`
	BalanceMinor int64  `json:"balance_minor"`
}

// supplierStatement answers GET books/suppliers/{id}/statement/: each approved bill and each payment, oldest first,
// with the balance owed after it.
func (h *Handler) supplierStatement(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	ctx := r.Context()
	sup, err := h.q.SchoolSupplier(ctx, dbgen.SchoolSupplierParams{SchoolID: school, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
		return
	}
	if err != nil {
		serverError(w, "supplier", err)
		return
	}
	rows, err := h.q.SupplierStatement(ctx, dbgen.SupplierStatementParams{SchoolID: school, SupplierID: pgtype.Int8{Int64: id, Valid: true}})
	if err != nil {
		serverError(w, "supplier statement", err)
		return
	}
	lines := make([]statementLine, 0, len(rows))
	var balance int64
	for _, row := range rows {
		balance += row.ChargeMinor - row.PaidMinor
		lines = append(lines, statementLine{
			Date: row.Day.Time.Format(dateLayout), Kind: row.Kind, Reference: row.Reference, Description: row.Description,
			ChargeMinor: row.ChargeMinor, PaidMinor: row.PaidMinor, BalanceMinor: balance,
		})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"supplier": sup.Name, "terms_days": sup.TermsDays, "lines": lines, "balance_minor": balance})
}

type agingRow struct {
	SupplierID int64  `json:"supplier_id"`
	Supplier   string `json:"supplier"`
	Current    int64  `json:"current"`
	Days1To30  int64  `json:"days_1_30"`
	Days31To60 int64  `json:"days_31_60"`
	Days61To90 int64  `json:"days_61_90"`
	Over90     int64  `json:"over_90"`
	TotalMinor int64  `json:"total_minor"`
}

const hoursPerDay = 24

// add puts what a bill still owes in the bucket for how many days it is past due.
func (a *agingRow) add(late int, owed int64) {
	switch {
	case late <= 0:
		a.Current += owed
	case late <= 30:
		a.Days1To30 += owed
	case late <= 60:
		a.Days31To60 += owed
	case late <= 90:
		a.Days61To90 += owed
	default:
		a.Over90 += owed
	}
	a.TotalMinor += owed
}

// payablesAging answers GET books/payables/aging/: what the school owes each supplier, by how long it is overdue
// today (Kampala time).
func (h *Handler) payablesAging(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	rows, err := h.q.OutstandingBills(r.Context(), school)
	if err != nil {
		serverError(w, "payables", err)
		return
	}
	now := time.Now().In(kampala)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	list := []*agingRow{}
	index := map[string]*agingRow{}
	var total agingRow
	for _, b := range rows {
		row, seen := index[b.Supplier]
		if !seen {
			row = &agingRow{SupplierID: b.SupplierID, Supplier: b.Supplier}
			index[b.Supplier] = row
			list = append(list, row)
		}
		late := int(today.Sub(b.DueOn.Time).Hours() / hoursPerDay)
		row.add(late, b.OwedMinor)
		total.add(late, b.OwedMinor)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"as_of": today.Format(dateLayout), "results": list, "total_minor": total.TotalMinor,
		"totals": map[string]int64{"current": total.Current, "days_1_30": total.Days1To30, "days_31_60": total.Days31To60, "days_61_90": total.Days61To90, "over_90": total.Over90},
	})
}
