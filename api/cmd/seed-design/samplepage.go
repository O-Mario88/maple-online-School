package main

import (
	"slices"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

// samplePagePDF is a one-page document with a title and a few lines, which says it is a sample.
func samplePagePDF(title string, lines ...string) []byte {
	p := pdfdoc.New()
	p.Text(pdfdoc.MarginX, title, true, 18)
	p.Next(24)
	p.Rule()
	p.Next(16)
	for _, line := range append(slices.Clone(lines), "Sample document of Maple's design database.") {
		p.Text(pdfdoc.MarginX, line, false, 11)
		p.Next(18)
	}
	return p.Bytes()
}
