package examreg

// The verification slip (Edwin's mockup 17): what the centre checked at the visit, printed for the candidate to take home.

import (
	"encoding/json"
	"fmt"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

const (
	slipMark = 395
	// signatureScale fits the sheet a signature is drawn on into the slip, in points.
	signatureScale = 0.3
	signatureSpace = 92
)

// slip is GET /schools/{school}/exam-applications/{app}/visit/slip/, once every check is made.
func (h *Handler) slip(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	v, err := visitOf(r.Context(), h.pool, pathID(r, "app"), school)
	if err == nil && !v.Visit.Ready {
		err = conflict("The slip is ready once every check is made.")
	}
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s-verification-slip.pdf"`, v.Application.Reference))
	_, _ = w.Write(slipDocument(v))
}

func slipDocument(v visitRow) []byte {
	a, c := v.Application, v.Visit
	p := pdfdoc.New()
	x := pdfdoc.MarginX
	pdfHead(p, "VERIFICATION SLIP", slipMark, "National exam registration: checked in person")
	rows := [][2]string{
		{"Candidate", a.LearnerName},
		{"Application reference", a.Reference},
		{"Date of birth", bornOn(a.Personal)},
		{"Examination", fmt.Sprintf("%s %d", a.Exam, a.Year)},
		{"Candidate type", candidateType(a)},
		{"Checked at", withNumber(a.SchoolName, a.CentreNumber)},
		{"Checked in", longDay(*c.CheckedInAt) + ", " + clock(*c.CheckedInAt) + " EAT"},
		{"Checked in by", c.by},
	}
	if a.Sitting != nil {
		rows = append(rows, [2]string{"Exam sitting venue", joined(withNumber(a.Sitting.Name, a.Sitting.Code), a.Sitting.Hall)})
	}
	pdfRows(p, rows)
	p.Text(x, "Originals seen", true, 11)
	p.Next(pdfdoc.LineGap)
	for _, o := range c.Originals {
		p.Text(x, "•  "+o.Label, false, 10)
		p.Next(pdfdoc.LineGap)
	}
	p.Text(x, "•  Identity matched with the application", false, 10)
	p.Next(28)
	p.Text(x, "Signed by "+c.Signature.Name+" ("+c.Signature.Relationship+")", true, 11)
	p.Next(pdfdoc.LineGap)
	p.Text(x, longDay(c.Signature.SignedAt)+", "+clock(c.Signature.SignedAt)+" EAT", false, 10)
	p.Next(10)
	pdfSignature(p, c.Signature.Strokes)
	p.Next(signatureSpace)
	for _, line := range []string{
		"This slip shows that the school checked the candidate's original documents. It is not official registration with the",
		"examination board, and it does not admit or enrol the candidate at the school.",
	} {
		p.Text(x, line, false, 9)
		p.Next(12)
	}
	return p.Bytes()
}

func pdfSignature(p *pdfdoc.Pages, strokes json.RawMessage) {
	var lines [][]float64
	if err := json.Unmarshal(strokes, &lines); err != nil {
		return
	}
	for _, line := range lines {
		points := make([][2]float64, 0, len(line)/2)
		for i := 0; i+1 < len(line); i += 2 {
			points = append(points, [2]float64{pdfdoc.MarginX + line[i]*signatureScale, line[i+1] * signatureScale})
		}
		p.Line(points)
	}
}
