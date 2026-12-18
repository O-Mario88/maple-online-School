package finance

// The family's own fees papers (Edwin, 18 Dec 2026: "financial transparency: itemized fees, payment history,
// outstanding balances, downloadable receipts"): an invoice's payment history, and the invoice, each receipt, all of
// an invoice's receipts and the learner's statement as printable PDFs (platform/pdfdoc). Each is served only to
// someone who may see the learner's fees: their family, the learner, and the school's finance staff.

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

const (
	docX      = pdfdoc.MarginX
	docRight  = pdfdoc.PageW - pdfdoc.MarginX
	docGap    = pdfdoc.LineGap
	docLabelW = 110
	docBilled = 380
	docPaid   = 460
	docDate   = "2 Jan 2006"
	// docEntryMost is the most characters of a statement entry that fit its column.
	docEntryMost = 42
)

// eat is the schools' time (East Africa Time keeps no daylight saving).
var eat = time.FixedZone("EAT", 3*60*60)

func (h *Handler) mountFamilyDocuments(r chi.Router) {
	r.Get(prefix+"invoices/{id}/payments/", h.invoicePayments)
	r.Get(prefix+"invoices/{id}/pdf/", h.invoicePDF)
	r.Get(prefix+"invoices/{id}/receipts/", h.receiptsPDF)
	r.Get(prefix+"payments/{id}/receipt/", h.receiptPDF)
	r.Get(prefix+"students/{id}/statement/pdf/", h.statementPDF)
}

// visiblePayments are the settled payments of an invoice the viewer may see.
func (h *Handler) visiblePayments(w http.ResponseWriter, r *http.Request) (Invoice, []Payment, bool) {
	v, ok := h.viewer(w, r)
	if !ok {
		return Invoice{}, nil, false
	}
	inv, ok := h.visibleInvoice(w, r, v, pathID(r))
	if !ok {
		return Invoice{}, nil, false
	}
	payments, err := h.store.InvoicePayments(r.Context(), inv.ID)
	if err != nil {
		serverError(w, "invoice payments", err)
		return Invoice{}, nil, false
	}
	return inv, payments, true
}

func (h *Handler) invoicePayments(w http.ResponseWriter, r *http.Request) {
	if _, payments, ok := h.visiblePayments(w, r); ok {
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(payments), "next": nil, "previous": nil, "results": payments})
	}
}

func (h *Handler) invoicePDF(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	if inv, ok := h.visibleInvoice(w, r, v, pathID(r)); ok {
		writePDF(w, inv.Number, invoicePaper(inv))
	}
}

func (h *Handler) receiptsPDF(w http.ResponseWriter, r *http.Request) {
	if inv, payments, ok := h.visiblePayments(w, r); ok {
		writePDF(w, inv.Number+"-receipts", receiptsPaper(inv, payments))
	}
}

func (h *Handler) receiptPDF(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	p, err := h.store.Payment(r.Context(), pathID(r))
	if err == nil && (!v.sees(p.School, p.Student) || p.Status != "successful" || p.ReceiptNumber == nil) {
		err = ErrNotFound
	}
	switch {
	case errors.Is(err, ErrNotFound):
		notFound(w)
	case err != nil:
		serverError(w, "receipt", err)
	default:
		writePDF(w, *p.ReceiptNumber, receiptPaper(p))
	}
}

func (h *Handler) statementPDF(w http.ResponseWriter, r *http.Request) {
	v, ok := h.viewer(w, r)
	if !ok {
		return
	}
	student := pathID(r)
	school, err := strconv.ParseInt(r.URL.Query().Get("school"), 10, 64)
	if err != nil || school <= 0 {
		badRequest(w, "Choose a school (?school=).")
		return
	}
	if !v.sees(school, student) {
		notFound(w)
		return
	}
	st, err := h.store.Statement(r.Context(), school, student)
	if err != nil {
		serverError(w, "statement", err)
		return
	}
	learner, place, err := h.store.StatementNames(r.Context(), school, student)
	if errors.Is(err, ErrNotFound) {
		notFound(w)
		return
	}
	if err != nil {
		serverError(w, "statement names", err)
		return
	}
	writePDF(w, "statement-"+strconv.FormatInt(student, 10), statementPaper(st, learner, place, time.Now()))
}

func writePDF(w http.ResponseWriter, name string, doc []byte) {
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`.pdf"`)
	_, _ = w.Write(doc)
}

// paperHead starts a paper with its title and the rows that say whose it is (an empty value is left out).
func paperHead(title string, rows [][2]string) *pdfdoc.Pages {
	p := pdfdoc.New()
	p.Text(docX, "Maple", true, 20)
	p.TextRight(docRight, title, true, 16)
	p.Next(32)
	for _, row := range rows {
		if row[1] == "" {
			continue
		}
		p.Text(docX, row[0], true, 10)
		p.Text(docX+docLabelW, row[1], false, 10)
		p.Next(docGap)
	}
	p.Next(12)
	return p
}

func amountRow(p *pdfdoc.Pages, label, amount string, bold bool) {
	p.Text(docX, label, bold, 10)
	p.TextRight(docRight, amount, bold, 10)
	p.Next(docGap)
}

func invoicePaper(inv Invoice) []byte {
	due := ""
	if inv.DueDate != nil {
		if d, err := time.Parse(time.DateOnly, *inv.DueDate); err == nil {
			due = d.Format(docDate)
		}
	}
	p := paperHead("INVOICE", [][2]string{
		{"Invoice", inv.Number}, {"Learner", inv.StudentName},
		{"Issued", inv.CreatedAt.In(eat).Format(docDate)}, {"Due", due}, {"Status", statusName(inv.Status)},
	})
	p.Text(docX, "Fee", true, 10)
	p.TextRight(docRight, "Amount", true, 10)
	p.Next(docGap)
	p.Rule()
	for _, l := range inv.Lines {
		amountRow(p, l.Description, money(l.AmountMinor, inv.Currency), false)
	}
	p.Rule()
	amountRow(p, "Total", money(inv.TotalMinor, inv.Currency), true)
	amountRow(p, "Paid", money(inv.PaidMinor, inv.Currency), false)
	if inv.CreditedMinor > 0 {
		amountRow(p, "Bursaries and credits", money(inv.CreditedMinor, inv.Currency), false)
	}
	amountRow(p, "Balance due", money(inv.BalanceMinor, inv.Currency), true)
	return p.Bytes()
}

func paidOn(p Payment) time.Time {
	if p.CompletedAt != nil {
		return p.CompletedAt.In(eat)
	}
	return p.CreatedAt.In(eat)
}

// capitalized starts s with a capital: "Cash", "Bank transfer", "MTN Mobile Money".
func capitalized(s string) string {
	if s == "" {
		return ""
	}
	return strings.ToUpper(s[:1]) + s[1:]
}

func receiptPaper(p Payment) []byte {
	d := paperHead("RECEIPT", [][2]string{
		{"Receipt", *p.ReceiptNumber}, {"School", p.SchoolName}, {"Learner", p.StudentName},
		{"Invoice", p.InvoiceNumber}, {"Paid on", paidOn(p).Format(docDate)}, {"Method", capitalized(methodName(p.Method))},
		{"Reference", p.ProviderReference},
	})
	d.Rule()
	amountRow(d, "Amount received", money(p.AmountMinor, p.Currency), true)
	d.Next(12)
	d.Text(docX, "Thank you. Keep this receipt as your record of payment.", false, 9)
	return d.Bytes()
}

func receiptsPaper(inv Invoice, payments []Payment) []byte {
	p := paperHead("RECEIPTS", [][2]string{{"Invoice", inv.Number}, {"Learner", inv.StudentName}})
	p.Text(docX, "Date", true, 10)
	p.Text(docX+90, "Receipt", true, 10)
	p.Text(docX+200, "Method", true, 10)
	p.TextRight(docRight, "Amount", true, 10)
	p.Next(docGap)
	p.Rule()
	var total int64
	for _, pay := range payments {
		receipt := ""
		if pay.ReceiptNumber != nil {
			receipt = *pay.ReceiptNumber
		}
		p.Text(docX, paidOn(pay).Format(docDate), false, 10)
		p.Text(docX+90, receipt, false, 10)
		p.Text(docX+200, capitalized(methodName(pay.Method)), false, 10)
		p.TextRight(docRight, money(pay.AmountMinor, pay.Currency), false, 10)
		p.Next(docGap)
		total += pay.AmountMinor
	}
	if len(payments) == 0 {
		p.Text(docX, "No payments yet.", false, 10)
		p.Next(docGap)
	}
	p.Rule()
	amountRow(p, "Total paid", money(total, inv.Currency), true)
	amountRow(p, "Balance due", money(inv.BalanceMinor, inv.Currency), true)
	return p.Bytes()
}

func statementPaper(st Statement, learner, school string, now time.Time) []byte {
	currency := defaultCurrency
	if len(st.Lines) > 0 {
		currency = st.Lines[0].Currency
	}
	p := paperHead("STATEMENT", [][2]string{{"School", school}, {"Learner", learner}, {"As at", now.In(eat).Format(docDate)}})
	p.Text(docX, "Date", true, 10)
	p.Text(docX+80, "Entry", true, 10)
	p.TextRight(docBilled, "Billed", true, 10)
	p.TextRight(docPaid, "Paid", true, 10)
	p.TextRight(docRight, "Balance", true, 10)
	p.Next(docGap)
	p.Rule()
	for _, l := range st.Lines {
		p.Text(docX, l.Date.In(eat).Format(docDate), false, 9)
		p.Text(docX+80, statementEntry(l), false, 9)
		if l.DebitMinor > 0 {
			p.TextRight(docBilled, pdfdoc.Grouped(l.DebitMinor), false, 9)
		}
		if l.CreditMinor > 0 {
			p.TextRight(docPaid, pdfdoc.Grouped(l.CreditMinor), false, 9)
		}
		p.TextRight(docRight, pdfdoc.Grouped(l.BalanceMinor), false, 9)
		p.Next(docGap)
	}
	p.Rule()
	amountRow(p, "Balance", money(st.BalanceMinor, currency), true)
	return p.Bytes()
}

// statementEntry is a statement line's reference and memo, short enough for its column.
func statementEntry(l StatementLine) string {
	s := []rune(strings.TrimSpace(l.Reference + " " + l.Memo))
	if len(s) > docEntryMost {
		s = append(s[:docEntryMost-1], '…')
	}
	return string(s)
}

func statusName(s string) string {
	switch s {
	case "partially_paid":
		return "Part paid"
	case "issued":
		return "Unpaid"
	default:
		return capitalized(s)
	}
}
