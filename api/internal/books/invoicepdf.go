package books

// The design's Download PDF: one invoice as a printable A4 PDF (platform/pdfdoc), starting a new page when the
// items run past the bottom margin.

import (
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

const (
	marginX        = pdfdoc.MarginX
	lineGap        = pdfdoc.LineGap
	colQty, colPer = 330, 390
	colTotal       = 480
)

func longDate(d string) string {
	t, err := time.Parse(time.DateOnly, d)
	if err != nil {
		return d
	}
	return t.Format(dayMonth)
}

// invoiceDocument lays out one invoice.
func invoiceDocument(i Invoice) []byte {
	p := pdfdoc.New()
	p.Text(marginX, maple, true, 20)
	p.Text(colTotal-40, "INVOICE", true, 16)
	p.Next(28)
	p.Text(marginX, i.Number, true, 12)
	p.Text(colTotal-40, i.Status, false, 11)
	p.Next(28)
	billed := i.Customer
	if i.Kind == learner && i.LearnerAge != nil && *i.LearnerAge < adultAge && i.Guardian != "" {
		billed = i.Guardian + " (guardian of " + i.Customer + ")"
	}
	for _, row := range [][2]string{
		{"Billed to", billed}, {"Place", i.Place}, {"Contact", i.Contact},
		{"Issued", longDate(i.IssuedOn)}, {"Due", longDate(i.DueOn) + " (" + i.Terms + ")"}, {"Currency", i.Currency},
	} {
		if row[1] == "" {
			continue
		}
		p.Text(marginX, row[0], true, 10)
		p.Text(marginX+90, row[1], false, 10)
		p.Next(lineGap)
	}
	p.Next(12)
	p.Text(marginX, "Description", true, 10)
	p.Text(colQty, "Qty", true, 10)
	p.Text(colPer, "Unit price", true, 10)
	p.Text(colTotal, "Amount", true, 10)
	p.Next(lineGap)
	p.Rule()
	for _, l := range i.Lines {
		p.Text(marginX, l.Description, false, 10)
		p.Text(colQty, strconv.Itoa(int(l.Qty)), false, 10)
		p.Text(colPer, money(l.UnitPriceMinor, i.Currency), false, 10)
		p.Text(colTotal, money(int64(l.Qty)*l.UnitPriceMinor, i.Currency), false, 10)
		p.Next(lineGap)
	}
	p.Rule()
	t := i.Totals
	sums := [][2]string{{"Subtotal", money(t.Subtotal, i.Currency)}}
	if t.Discount > 0 {
		sums = append(sums, [2]string{"Discount", "-" + money(t.Discount, i.Currency)})
	}
	sums = append(sums, [2]string{fmt.Sprintf("Tax (%d%%)", i.TaxPct), money(t.Tax, i.Currency)}, [2]string{"Total", money(t.Total, i.Currency)})
	if t.Paid > 0 {
		sums = append(sums, [2]string{"Paid", "-" + money(t.Paid, i.Currency)})
	}
	if t.Credited > 0 {
		sums = append(sums, [2]string{"Credit notes", "-" + money(t.Credited, i.Currency)})
	}
	sums = append(sums, [2]string{"Balance due", money(t.Balance, i.Currency)})
	for _, s := range sums {
		bold := s[0] == "Total" || s[0] == "Balance due"
		p.Text(colPer, s[0], bold, 10)
		p.Text(colTotal, s[1], bold, 10)
		p.Next(lineGap)
	}
	if i.Notes != "" {
		p.Next(12)
		p.Text(marginX, "Notes", true, 10)
		p.Next(lineGap)
		p.Text(marginX, i.Notes, false, 10)
		p.Next(lineGap)
	}
	p.Next(12)
	p.Text(marginX, "Pay by mobile money, card, bank transfer or cash at school. Ask Maple for a payment link.", false, 9)
	return p.Bytes()
}

func (h *Handler) invoicePDF(w http.ResponseWriter, r *http.Request) {
	number := chi.URLParam(r, "number")
	i, err := h.oneInvoice(r.Context(), dbgen.New(h.pool), number)
	if err != nil {
		fail(w, "invoice pdf", err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="`+i.Number+`.pdf"`)
	_, _ = w.Write(invoiceDocument(i))
}
