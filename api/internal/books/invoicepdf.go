package books

// The design's Download PDF: one invoice as a printable A4 PDF, written here so no PDF library is needed. It uses
// the two standard Helvetica fonts (every reader has them) in WinAnsi encoding, and starts a new page when the
// items run past the bottom margin.

import (
	"bytes"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	pageW, pageH   = 595, 842
	marginX        = 50
	topY, bottomY  = 790, 70
	lineGap        = 16
	colQty, colPer = 330, 390
	colTotal       = 480
)

// winAnsi is the WinAnsi byte for the punctuation the page's text uses outside Latin-1.
var winAnsi = map[rune]byte{'–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '…': 0x85}

// pdfText escapes a string for a PDF text operator, in WinAnsi.
func pdfText(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r == '(' || r == ')' || r == '\\':
			b.WriteByte('\\')
			b.WriteRune(r)
		case r >= 0x20 && r < 0x7f:
			b.WriteRune(r)
		case winAnsi[r] != 0:
			fmt.Fprintf(&b, "\\%03o", winAnsi[r])
		case r >= 0xa0 && r <= 0xff:
			fmt.Fprintf(&b, "\\%03o", r)
		default:
			b.WriteByte('?')
		}
	}
	return b.String()
}

// pdfPages lays out text on pages; each page is a content stream.
type pdfPages struct {
	pages []*bytes.Buffer
	y     int
}

func (p *pdfPages) newPage() {
	p.pages = append(p.pages, &bytes.Buffer{})
	p.y = topY
}

// text writes s at x on the current line, bold or regular, at size.
func (p *pdfPages) text(x int, s string, bold bool, size int) {
	font := "F1"
	if bold {
		font = "F2"
	}
	fmt.Fprintf(p.pages[len(p.pages)-1], "BT /%s %d Tf %d %d Td (%s) Tj ET\n", font, size, x, p.y, pdfText(s))
}

// next moves down a line, onto a new page when the page is full.
func (p *pdfPages) next(gap int) {
	p.y -= gap
	if p.y < bottomY {
		p.newPage()
	}
}

// rule draws a thin line across the page.
func (p *pdfPages) rule() {
	fmt.Fprintf(p.pages[len(p.pages)-1], "0.8 w %d %d m %d %d l S\n", marginX, p.y+10, pageW-marginX, p.y+10)
}

// bytes assembles the pages into a PDF file with its cross-reference table.
func (p *pdfPages) bytes() []byte {
	var out bytes.Buffer
	offsets := []int{}
	object := func(body string) {
		offsets = append(offsets, out.Len())
		fmt.Fprintf(&out, "%d 0 obj\n%s\nendobj\n", len(offsets), body)
	}
	out.WriteString("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
	n := len(p.pages)
	kids := make([]string, n)
	for k := range p.pages {
		kids[k] = strconv.Itoa(5+2*k) + " 0 R"
	}
	object("<< /Type /Catalog /Pages 2 0 R >>")
	object(fmt.Sprintf("<< /Type /Pages /Kids [%s] /Count %d >>", strings.Join(kids, " "), n))
	object("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
	object("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>")
	for k, page := range p.pages {
		object(fmt.Sprintf("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d %d] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents %d 0 R >>", pageW, pageH, 6+2*k))
		object(fmt.Sprintf("<< /Length %d >>\nstream\n%sendstream", page.Len(), page.String()))
	}
	xref := out.Len()
	fmt.Fprintf(&out, "xref\n0 %d\n0000000000 65535 f \n", len(offsets)+1)
	for _, o := range offsets {
		fmt.Fprintf(&out, "%010d 00000 n \n", o)
	}
	fmt.Fprintf(&out, "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(offsets)+1, xref)
	return out.Bytes()
}

func longDate(d string) string {
	t, err := time.Parse(time.DateOnly, d)
	if err != nil {
		return d
	}
	return t.Format(dayMonth)
}

// invoiceDocument lays out one invoice.
func invoiceDocument(i Invoice) []byte {
	p := &pdfPages{}
	p.newPage()
	p.text(marginX, maple, true, 20)
	p.text(colTotal-40, "INVOICE", true, 16)
	p.next(28)
	p.text(marginX, i.Number, true, 12)
	p.text(colTotal-40, i.Status, false, 11)
	p.next(28)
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
		p.text(marginX, row[0], true, 10)
		p.text(marginX+90, row[1], false, 10)
		p.next(lineGap)
	}
	p.next(12)
	p.text(marginX, "Description", true, 10)
	p.text(colQty, "Qty", true, 10)
	p.text(colPer, "Unit price", true, 10)
	p.text(colTotal, "Amount", true, 10)
	p.next(lineGap)
	p.rule()
	for _, l := range i.Lines {
		p.text(marginX, l.Description, false, 10)
		p.text(colQty, strconv.Itoa(int(l.Qty)), false, 10)
		p.text(colPer, money(l.UnitPriceMinor, i.Currency), false, 10)
		p.text(colTotal, money(int64(l.Qty)*l.UnitPriceMinor, i.Currency), false, 10)
		p.next(lineGap)
	}
	p.rule()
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
		p.text(colPer, s[0], bold, 10)
		p.text(colTotal, s[1], bold, 10)
		p.next(lineGap)
	}
	if i.Notes != "" {
		p.next(12)
		p.text(marginX, "Notes", true, 10)
		p.next(lineGap)
		p.text(marginX, i.Notes, false, 10)
		p.next(lineGap)
	}
	p.next(12)
	p.text(marginX, "Pay by mobile money, card, bank transfer or cash at school. Ask Maple for a payment link.", false, 9)
	return p.bytes()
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
