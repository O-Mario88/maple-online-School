package finance

// HTTP for the Student Ledger: a learner's term ledger, its exports, and fee adjustments.

import (
	"bytes"
	"encoding/csv"
	"errors"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const exportDate = "02/01/2006" // Uganda's day-first dates, as QuickBooks and Xero read them for a UG company

type adjustInput struct {
	AmountMinor int64  `json:"amount_minor"`
	Reason      string `json:"reason"`
}

// adjust waives part of an invoice for a stated reason.
func (h *Handler) adjust(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	var in adjustInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		badRequest(w, "Send amount_minor and a reason.")
		return
	}
	inv, ok := h.visibleInvoice(w, r, v, pathID(r))
	if !ok {
		return
	}
	if !v.can(inv.School, finaccess.Create) {
		forbidden(w, "Only the Bursar adjusts fees.")
		return
	}
	reason := strings.TrimSpace(in.Reason)
	if n := utf8.RuneCountInString(reason); n < minReasonLen || n > maxReasonLen {
		badRequest(w, "Give a reason of 5 to 300 characters.")
		return
	}
	if !validAmount(in.AmountMinor) {
		badRequest(w, "Enter an amount above zero.")
		return
	}
	adj, err := h.store.AdjustAuthorized(r.Context(), inv, in.AmountMinor, reason, v.UserID)
	switch {
	case errors.Is(err, finaccess.ErrNotAuthorized):
		httpx.WriteError(w, http.StatusConflict, "authorization_needed", "An adjustment above UGX 500,000 needs the Director's or Head Teacher's authorization first.")
	case errors.Is(err, finaccess.ErrOwnAuthorization):
		forbidden(w, "Someone other than the person adjusting the fees authorizes it.")
	case errors.Is(err, ErrVoid):
		badRequest(w, "That invoice was cancelled.")
	case errors.Is(err, ErrExceedsBalance):
		badRequest(w, "Adjust up to what the invoice still owes.")
	case err != nil:
		serverError(w, "adjust", err)
	default:
		h.audit(inv.School, v.UserID, "fee_adjusted", "invoice", inv.ID, inv.Number, nil, map[string]any{"amount_minor": in.AmountMinor, "reason": reason})
		httpx.WriteJSON(w, http.StatusCreated, adj)
	}
}

// studentLedger loads the ledger named by the path, ?school= and ?term=, for a viewer who may see it.
func (h *Handler) studentLedger(w http.ResponseWriter, r *http.Request) (StudentLedger, bool) {
	v, ok := h.viewer(w, r)
	if !ok {
		return StudentLedger{}, false
	}
	student := pathID(r)
	school, err := strconv.ParseInt(r.URL.Query().Get("school"), 10, 64)
	if err != nil || school <= 0 {
		badRequest(w, "Choose a school (?school=).")
		return StudentLedger{}, false
	}
	if !v.sees(school, student) {
		notFound(w)
		return StudentLedger{}, false
	}
	l, err := h.store.Ledger(r.Context(), school, student, queryID(r.URL.Query().Get("term")), time.Now())
	if err != nil {
		serverError(w, "ledger", err)
		return StudentLedger{}, false
	}
	if h.photos != nil {
		links, err := h.photos.Links(r.Context(), []int64{student})
		if err != nil {
			serverError(w, "ledger photo", err)
			return StudentLedger{}, false
		}
		if link, ok := links[student]; ok {
			l.Student.PhotoURL = &link
		}
	}
	return l, true
}

func (h *Handler) ledger(w http.ResponseWriter, r *http.Request) {
	if l, ok := h.studentLedger(w, r); ok {
		httpx.WriteJSON(w, http.StatusOK, l)
	}
}

// ledgerExport answers the term's ledger as the page lists it (format=csv) or its double entries as a QuickBooks
// or Xero journal import.
func (h *Handler) ledgerExport(w http.ResponseWriter, r *http.Request) {
	format := r.URL.Query().Get("format")
	if format != "csv" && format != "quickbooks" && format != "xero" {
		badRequest(w, "Choose format=csv, quickbooks or xero.")
		return
	}
	l, ok := h.studentLedger(w, r)
	if !ok {
		return
	}
	// Finance staff export only with the right to; a family exports its own child's ledger.
	if v, ok := h.viewer(w, r); !ok {
		return
	} else if v.runs(l.School) && !v.can(l.School, finaccess.Export) {
		forbidden(w, "Only the school's finance staff allowed to export reports download them.")
		return
	}
	var rows [][]string
	if format == "csv" {
		rows = ledgerCSV(l)
	} else {
		journals := make([]int64, 0, len(l.Transactions))
		for _, t := range l.Transactions {
			if t.Journal > 0 {
				journals = append(journals, t.Journal)
			}
		}
		lines, err := h.store.LedgerJournalLines(r.Context(), l.Student.ID, journals)
		if err != nil {
			serverError(w, "ledger export", err)
			return
		}
		rows = journalImport(format, l.Student.Name, lines)
	}
	var buf bytes.Buffer
	out := csv.NewWriter(&buf)
	out.UseCRLF = true
	if err := out.WriteAll(rows); err != nil {
		serverError(w, "ledger export", err)
		return
	}
	name := strings.ReplaceAll(strings.ToLower(l.Student.Name), " ", "-") + "-ledger-" + format + ".csv"
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	_, _ = w.Write(buf.Bytes())
}

func ledgerCSV(l StudentLedger) [][]string {
	rows := [][]string{{"Date", "Description", "Type", "Payment Method", "Reference", "Debit (UGX)", "Credit (UGX)", "Balance (UGX)", "Created By"}}
	for _, t := range l.Transactions {
		rows = append(rows, []string{
			t.Date.In(schoolZone).Format(time.DateOnly), t.Description, t.Type, t.Method, t.Reference,
			strconv.FormatInt(t.DebitMinor, 10), strconv.FormatInt(t.CreditMinor, 10), strconv.FormatInt(t.BalanceMinor, 10), t.By,
		})
	}
	return rows
}

// journalImport lays the double entries out as QuickBooks Online's journal import (Debits and Credits columns) or
// Xero's manual journal import (one signed Amount, credits negative).
func journalImport(format, student string, lines []dbgen.LedgerJournalLinesRow) [][]string {
	var rows [][]string
	if format == "quickbooks" {
		rows = [][]string{{"Journal No", "Journal Date", "Account", "Debits", "Credits", "Description", "Name"}}
	} else {
		rows = [][]string{{"*Narration", "*Date", "Description", "*AccountCode", "*TaxRate", "*Amount"}}
	}
	for _, l := range lines {
		day := l.CreatedAt.Time.In(schoolZone).Format(exportDate)
		if format == "quickbooks" {
			rows = append(rows, []string{l.Reference, day, l.AccountCode + " " + l.AccountName, amountCell(l.DebitMinor), amountCell(l.CreditMinor), l.Memo, student})
			continue
		}
		rows = append(rows, []string{l.Reference + " " + l.Memo, day, l.Memo, l.AccountCode, "Tax Exempt", strconv.FormatInt(l.DebitMinor-l.CreditMinor, 10)})
	}
	return rows
}

func amountCell(n int64) string {
	if n == 0 {
		return ""
	}
	return strconv.FormatInt(n, 10)
}
