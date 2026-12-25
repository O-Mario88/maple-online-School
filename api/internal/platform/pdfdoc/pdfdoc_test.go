package pdfdoc

import (
	"strings"
	"testing"
)

func TestGroupedAndEscape(t *testing.T) {
	for n, want := range map[int64]string{0: "0", 999: "999", 1000: "1,000", 1800000: "1,800,000", -100000: "-100,000"} {
		if got := Grouped(n); got != want {
			t.Errorf("Grouped(%d) = %q, want %q", n, got, want)
		}
	}
	if got := Escape("Rent (Oct) – £5 ✓"); got != `Rent \(Oct\) \226 \2435 ?` {
		t.Errorf("Escape: %q", got)
	}
}

func TestABarFillsItsPlaceUnderTheCurrentLine(t *testing.T) {
	p := New()
	p.Bar(50, 1.5, 40)
	if out := string(p.Bytes()); !strings.Contains(out, "50.00 750 1.50 40 re f") {
		t.Errorf("a bar 40 points deep from the current line: %s", out)
	}
}

func TestPagesBreakAtTheBottom(t *testing.T) {
	p := New()
	for range 60 {
		p.Text(MarginX, "line", false, 10)
		p.Next(LineGap)
	}
	if p.Count() != 2 {
		t.Errorf("60 lines take two pages: %d", p.Count())
	}
	if out := string(p.Bytes()); !strings.HasPrefix(out, "%PDF-1.4") || !strings.Contains(out, "/Count 2") || !strings.HasSuffix(out, "%%EOF\n") {
		t.Errorf("a two-page PDF: %.80q", out)
	}
}

func TestWidthMeasuresHelveticaSoFiguresLineUpOnTheRight(t *testing.T) {
	if w := Width("1,000", 10); w != 25.02 {
		t.Errorf("four digits and a comma at 10 points: %v", w)
	}
	if Width("", 10) != 0 {
		t.Error("nothing has no width")
	}
	p := New()
	p.TextRight(545, "1,000", false, 10)
	if !strings.Contains(string(p.Bytes()), "520 790 Td (1,000)") {
		t.Errorf("the figure ends at the right edge: %s", p.Bytes())
	}
}

func TestALineIsDrawnThroughItsPointsUnderTheCurrentLine(t *testing.T) {
	p := New()
	p.Line([][2]float64{{50, 0}, {60, 10}, {70, 5}})
	if out := string(p.Bytes()); !strings.Contains(out, "50.00 790.00 m 60.00 780.00 l 70.00 785.00 l S") {
		t.Errorf("a line through three points: %s", out)
	}
}
