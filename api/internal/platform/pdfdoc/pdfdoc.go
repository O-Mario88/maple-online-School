// Package pdfdoc writes plain printable A4 PDFs without a PDF library: text in the two standard Helvetica fonts
// (every reader has them) in WinAnsi encoding, thin rules, and a new page when the text runs past the bottom margin.
// Maple's invoices, contract registers and journal entries are laid out with it.
package pdfdoc

import (
	"bytes"
	"fmt"
	"math"
	"strconv"
	"strings"
)

// The page and its margins, in points.
const (
	PageW, PageH  = 595, 842
	MarginX       = 50
	topY, bottomY = 790, 70
	// LineGap is the usual step from one line of 10-point text to the next.
	LineGap = 16
)

// winAnsi is the WinAnsi byte for the punctuation the pages use outside Latin-1.
var winAnsi = map[rune]byte{'–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '…': 0x85}

// Escape makes a string safe for a PDF text operator, in WinAnsi; a character WinAnsi lacks becomes '?'.
func Escape(s string) string {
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

// Pages lays out text from the top of the first page down; each page is a content stream.
type Pages struct {
	pages []*bytes.Buffer
	y     int
}

// New starts a document on its first page.
func New() *Pages {
	p := &Pages{}
	p.newPage()
	return p
}

func (p *Pages) newPage() {
	p.pages = append(p.pages, &bytes.Buffer{})
	p.y = topY
}

// Text writes s at x on the current line, bold or regular, at size.
func (p *Pages) Text(x int, s string, bold bool, size int) {
	font := "F1"
	if bold {
		font = "F2"
	}
	fmt.Fprintf(p.pages[len(p.pages)-1], "BT /%s %d Tf %d %d Td (%s) Tj ET\n", font, size, x, p.y, Escape(s))
}

// TextRight writes s so that it ends at x, for columns of figures.
func (p *Pages) TextRight(x int, s string, bold bool, size int) {
	p.Text(x-int(math.Round(Width(s, size))), s, bold, size)
}

// helvetica is the width, in thousandths of the font size, of the characters figures use; others count as 556.
var helvetica = map[rune]int{',': 278, '.': 278, ' ': 278, '-': 333, '(': 333, ')': 333, '%': 889}

// Width is how wide s is in Helvetica at size, near enough to line figures up on the right.
func Width(s string, size int) float64 {
	units := 0
	for _, r := range s {
		w, ok := helvetica[r]
		if !ok {
			w = 556
		}
		units += w
	}
	return float64(units*size) / 1000
}

// Next moves down by gap, onto a new page when the page is full.
func (p *Pages) Next(gap int) {
	p.y -= gap
	if p.y < bottomY {
		p.newPage()
	}
}

// Keep starts a new page when less than depth is left on this one, so what follows isn't split.
func (p *Pages) Keep(depth int) {
	if p.y-depth < bottomY {
		p.newPage()
	}
}

// Break starts a new page, for documents with one item to a page such as payslips.
func (p *Pages) Break() { p.newPage() }

// Rule draws a thin line across the page just above the current line.
func (p *Pages) Rule() {
	fmt.Fprintf(p.pages[len(p.pages)-1], "0.8 w %d %d m %d %d l S\n", MarginX, p.y+10, PageW-MarginX, p.y+10)
}

// Bar fills a black bar from the current line down, for barcodes; x and width are in points.
func (p *Pages) Bar(x, width float64, depth int) {
	fmt.Fprintf(p.pages[len(p.pages)-1], "%.2f %d %.2f %d re f\n", x, p.y-depth, width, depth)
}

// Squares fills the dark squares of a square code (a QR code) in a box of that side, x across and down from the
// current line.
func (p *Pages) Squares(x, side float64, dark [][]bool) {
	page, step := p.pages[len(p.pages)-1], side/float64(len(dark))
	for row, squares := range dark {
		for col := 0; col < len(squares); col++ {
			start := col
			for col < len(squares) && squares[col] {
				col++
			}
			if col > start {
				fmt.Fprintf(page, "%.3f %.3f %.3f %.3f re ", x+float64(start)*step, float64(p.y)-float64(row+1)*step, float64(col-start)*step, step)
			}
		}
	}
	page.WriteString("f\n")
}

// Line draws a thin line through points, each across from the page's left edge and down from the current line.
func (p *Pages) Line(points [][2]float64) {
	if len(points) < 2 {
		return
	}
	page := p.pages[len(p.pages)-1]
	page.WriteString("0.8 w ")
	for i, at := range points {
		op := "l"
		if i == 0 {
			op = "m"
		}
		fmt.Fprintf(page, "%.2f %.2f %s ", at[0], float64(p.y)-at[1], op)
	}
	page.WriteString("S\n")
}

// Count is the number of pages so far.
func (p *Pages) Count() int { return len(p.pages) }

// Bytes assembles the pages into a PDF file with its cross-reference table.
func (p *Pages) Bytes() []byte {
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
		object(fmt.Sprintf("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %d %d] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents %d 0 R >>", PageW, PageH, 6+2*k))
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

// Grouped writes a whole number with thousands separators: 1,000,000.
func Grouped(n int64) string {
	sign := ""
	if n < 0 {
		sign, n = "-", -n
	}
	s := strconv.FormatInt(n, 10)
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "," + s[i:]
	}
	return sign + s
}
