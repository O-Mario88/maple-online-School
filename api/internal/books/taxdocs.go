package books

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

// A VAT sale's own documents, laid out from the books when asked for: its tax invoice, and once eFRIS accepted it,
// the submission receipt with URA's fiscal document number.
const (
	saleInvoice    = "invoice"
	saleEFRIS      = "efris"
	docTitleSize   = 18
	docBodySize    = 10
	docLabelWidth  = 150
	docSectionGap  = 26
	docSellerTitle = "Maple Online School Ltd"
)

type saleDocument struct {
	row       TaxRow
	tin       string
	submitted *time.Time
}

func saleDocumentOf(ctx context.Context, tx pgx.Tx, reference string) (saleDocument, error) {
	sales, err := vatSales(ctx, tx, "r.reference = $1", reference)
	if err != nil {
		return saleDocument{}, err
	}
	if len(sales) == 0 {
		return saleDocument{}, pgx.ErrNoRows
	}
	d := saleDocument{row: sales[0]}
	if err := tx.QueryRow(ctx, `SELECT submitted_at FROM maple_efris_receipts WHERE reference = $1`, reference).Scan(&d.submitted); err != nil {
		return d, fmt.Errorf("the sale's receipt: %w", err)
	}
	err = tx.QueryRow(ctx, `SELECT tin FROM maple_vat_registration`).Scan(&d.tin)
	if errors.Is(err, pgx.ErrNoRows) {
		err = nil
	}
	return d, err
}

func layOut(title string, rows [][2]string) []byte {
	p := pdfdoc.New()
	p.Text(pdfdoc.MarginX, docSellerTitle, true, docTitleSize)
	p.Next(docSectionGap)
	p.Text(pdfdoc.MarginX, title, true, docBodySize+2)
	p.Next(pdfdoc.LineGap)
	p.Rule()
	for _, r := range rows {
		p.Next(pdfdoc.LineGap)
		p.Text(pdfdoc.MarginX, r[0], true, docBodySize)
		p.Text(pdfdoc.MarginX+docLabelWidth, r[1], false, docBodySize)
	}
	return p.Bytes()
}

func ugxText(n int64) string { return "UGX " + pdfdoc.Grouped(n) }

func (d saleDocument) invoice() []byte {
	t := d.row
	fdn := "Waiting for eFRIS"
	if t.EFRISReceipt != nil {
		fdn = *t.EFRISReceipt
	}
	return layOut("Tax Invoice "+t.Invoice, [][2]string{
		{"Seller TIN", d.tin}, {"Invoice No.", t.Invoice}, {"Reference No.", t.Reference}, {"Date", t.Date},
		{"Customer", t.Customer + " (" + t.Kind + ")"}, {"Item", t.Type}, {"Taxable amount", ugxText(t.Taxable)},
		{"VAT (18%)", ugxText(t.Tax)}, {"Total", ugxText(t.Total)}, {"Payment method", t.Method}, {"eFRIS fiscal document", fdn},
	})
}

func (d saleDocument) efrisReceipt() []byte {
	t := d.row
	return layOut("eFRIS Submission Receipt", [][2]string{
		{"Fiscal document No.", *t.EFRISReceipt}, {"Accepted by URA", d.submitted.In(eatZone).Format("2 Jan 2006, 15:04") + " (EAT)"},
		{"Seller TIN", d.tin}, {"Invoice No.", t.Invoice}, {"Reference No.", t.Reference}, {"Customer", t.Customer},
		{"Taxable amount", ugxText(t.Taxable)}, {"VAT (18%)", ugxText(t.Tax)}, {"Total", ugxText(t.Total)},
	})
}

var eatZone = time.FixedZone("EAT", 3*60*60)

// saleDocumentPDF answers a sale's tax invoice or its eFRIS submission receipt as a PDF.
func (h *Handler) saleDocumentPDF(w http.ResponseWriter, r *http.Request) {
	kind, reference := chi.URLParam(r, "kind"), chi.URLParam(r, "reference")
	if kind != saleInvoice && kind != saleEFRIS {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "A sale has its tax invoice and its eFRIS receipt.")
		return
	}
	var d saleDocument
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		d, err = saleDocumentOf(r.Context(), tx, reference)
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "There is no such sale.")
		return
	}
	if err != nil {
		fail(w, "the sale's document", err)
		return
	}
	data, name := d.invoice(), "Tax Invoice "+d.row.Invoice+".pdf"
	if kind == saleEFRIS {
		if d.row.EFRISReceipt == nil || d.submitted == nil {
			httpx.WriteError(w, http.StatusConflict, "not_submitted", "eFRIS hasn't accepted this sale yet. Resend it first.")
			return
		}
		data, name = d.efrisReceipt(), "eFRIS Submission Receipt "+d.row.Reference+".pdf"
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", attachmentName(name)))
	_, _ = w.Write(data)
}
