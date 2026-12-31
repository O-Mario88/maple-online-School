package schoolreportcards

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/qrcode"
)

const (
	colMark    = 260
	colGrade   = 320
	colComment = 370
	labelWidth = 110
	// The QR code is 22 mm across, large enough for a phone's camera on a printed card.
	qrSide = 64
)

// cardPDF is GET cards/{student}.pdf: the design's Download PDF, the card as an A4 page.
func (h *Handler) cardPDF(w http.ResponseWriter, r *http.Request) {
	c, err := h.loadCard(r)
	if err != nil {
		answer(w, "card pdf", err)
		return
	}
	writePDF(w, c, h.appURL)
}

func writePDF(w http.ResponseWriter, c cardJSON, app string) {
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s %s report card.pdf"`, safeName(c.Learner.Name), safeName(c.Term)))
	_, _ = w.Write(cardDocument(c, app))
}

// cardDocument lays out one card: the heading, the learner, each subject, the result, the comment and the sign-offs.
func cardDocument(c cardJSON, app string) []byte {
	p := pdfdoc.New()
	drawCard(p, c, app)
	return p.Bytes()
}

// drawCard writes the card from the current line down. app is where its QR code opens Maple's check of the card.
func drawCard(p *pdfdoc.Pages, c cardJSON, app string) {
	x := pdfdoc.MarginX
	p.Text(x, c.School, true, 18)
	p.Next(24)
	p.Text(x, c.Title, true, 13)
	p.Next(18)
	p.Text(x, fmt.Sprintf("ACADEMIC YEAR %d", c.Year), false, 10)
	if c.Edition > 1 {
		p.Next(16)
		p.Text(x, fmt.Sprintf("Corrected card, edition %d. It replaces the one issued before.", c.Edition), true, 10)
	}
	p.Next(26)
	for _, row := range [][2]string{{"Student Name", c.Learner.Name}, {"Admission No", c.Learner.Admission}, {"Class", c.Class},
		{"Term", fmt.Sprintf("%s, %d", c.Term, c.Year)}} {
		p.Text(x, row[0], true, 10)
		p.Text(x+labelWidth, row[1], false, 10)
		p.Next(pdfdoc.LineGap)
	}
	p.Next(10)
	p.Text(x, "Subject", true, 10)
	p.Text(colMark, "Marks", true, 10)
	p.Text(colGrade, "Grade", true, 10)
	p.Text(colComment, "Comment", true, 10)
	p.Next(pdfdoc.LineGap)
	p.Rule()
	p.Next(4)
	for _, s := range c.Subjects {
		p.Text(x, s.Name, false, 10)
		p.Text(colMark, formatMark(s.Mark), false, 10)
		p.Text(colGrade, s.Grade, false, 10)
		p.Text(colComment, s.Comment, false, 9)
		p.Next(pdfdoc.LineGap)
	}
	p.Rule()
	p.Next(pdfdoc.LineGap)
	p.Text(x, "Average", true, 10)
	p.Text(colMark, formatMark(c.Average), true, 10)
	p.Text(colGrade, c.Grade, true, 10)
	p.Next(pdfdoc.LineGap)
	if c.Position > 0 {
		p.Text(x, "Position in class", true, 10)
		p.Text(colMark, fmt.Sprintf("%d / %d", c.Position, c.Size), false, 10)
	}
	if c.Scale != "" {
		p.Next(pdfdoc.LineGap)
		p.Text(x, "Grades are on "+c.Scale+".", false, 9)
	}
	if len(c.NotAssessed) > 0 {
		p.Next(20)
		p.Text(x, "Set this term and not assessed", true, 10)
		for _, work := range c.NotAssessed {
			p.Next(pdfdoc.LineGap)
			p.Text(x, work, false, 10)
		}
	}
	p.Next(26)
	if c.Comment != "" {
		p.Text(x, "Class teacher's comment", true, 10)
		p.Next(pdfdoc.LineGap)
		p.Text(x, c.Comment, false, 10)
		p.Next(26)
	}
	for _, s := range []struct {
		role string
		who  signerJSON
	}{{"Class Teacher", c.Teacher}, {"Head Teacher", c.Head}} {
		if s.who.Name == "" {
			continue
		}
		p.Text(x, s.role, true, 10)
		p.Text(x+labelWidth, s.who.Name, false, 10)
		if s.who.Date != "" {
			p.Text(colComment, "Signed "+s.who.Date, false, 10)
		}
		p.Next(pdfdoc.LineGap)
	}
	if c.Verification != "" {
		p.Next(16)
		p.Keep(qrSide)
		if code, err := qrcode.Encode(strings.TrimRight(app, "/") + c.VerifyPath); err == nil {
			p.Squares(pdfdoc.PageW-pdfdoc.MarginX-qrSide, qrSide, code)
		}
		p.Text(x, "Maple Learning Passport", true, 10)
		p.Next(pdfdoc.LineGap)
		p.Text(x, "Verification ID "+c.Verification, false, 10)
		p.Next(pdfdoc.LineGap)
		p.Text(x, "Scan the code, or enter the ID on Maple's verify page, to check this card.", false, 9)
		p.Next(pdfdoc.LineGap)
	}
}
