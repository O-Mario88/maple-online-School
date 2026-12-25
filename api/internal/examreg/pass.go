package examreg

// The appointment pass (Edwin's mockup 13): what the learner shows at the centre when they bring their original
// documents, with the application's reference as a Code 39 barcode the centre can scan.

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

// eat is East African Time, the time of every examination centre Maple verifies; it has no summer time.
var eat = time.FixedZone("EAT", 3*60*60)

func longDay(t time.Time) string { return t.In(eat).Format("Monday, 2 January 2006") }
func clock(t time.Time) string   { return t.In(eat).Format("15:04") }

const (
	code39Wide   = 3
	passBarWidth = 1.1
	passBarDepth = 42
	passLabel    = 130
	// passMark is where the pass's name starts, so its bold capitals end at the right margin.
	passMark = 410
	// confirmedMark is the same for the confirmation, and paperHours is its timetable's last column.
	confirmedMark = 360
	paperHours    = 360
)

// code39Chars are the characters an application's reference uses, as nine bars and gaps, 1 for a wide one.
var code39Chars = map[rune]string{
	'0': "000110100", '1': "100100001", '2': "001100001", '3': "101100000", '4': "000110001",
	'5': "100110000", '6': "001110000", '7': "000100101", '8': "100100100", '9': "001100100",
	'E': "100011000", 'X': "010010001", '-': "010000101", '*': "010010100",
}

// code39 is the widths of the bars and gaps that spell text, a bar first, or false when it has a character this
// table lacks.
func code39(text string) ([]int, bool) {
	out := []int{}
	for _, r := range "*" + text + "*" {
		pattern, ok := code39Chars[r]
		if !ok {
			return nil, false
		}
		if len(out) > 0 {
			out = append(out, 1)
		}
		for _, wide := range pattern {
			if wide == '1' {
				out = append(out, code39Wide)
			} else {
				out = append(out, 1)
			}
		}
	}
	return out, true
}

// pass is GET /national-exams/applications/{app}/appointment-pass/, for the learner's own booked visit.
func (h *Handler) pass(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	a, err := scanApp(h.pool.QueryRow(r.Context(), appSelect+" WHERE a.id = $1 AND a.learner_id = $2", app, me))
	if err != nil {
		fail(w, r, err)
		return
	}
	if a.Status != stScheduled || a.visitStarts == nil || a.visitEnds == nil {
		fail(w, r, conflict("Book your visit first; the pass is for a booked visit."))
		return
	}
	var exam string
	if err := h.pool.QueryRow(r.Context(), `SELECT name FROM national_exam_types WHERE code = $1`, a.Exam).Scan(&exam); err != nil {
		fail(w, r, fmt.Errorf("examination: %w", err))
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s-appointment-pass.pdf"`, a.Reference))
	_, _ = w.Write(passDocument(a, exam))
}

// candidateType is how the board's notices name the sitting's candidates.
func candidateType(a application) string {
	category, _ := a.Requirement["category"].(string)
	if category == "" {
		return ""
	}
	return strings.ToUpper(category[:1]) + category[1:] + " candidate"
}

// withNumber is a centre with the board's number for it, when it has one.
func withNumber(name, number string) string {
	if number == "" {
		return name
	}
	return name + " (" + number + ")"
}

// pdfHead starts an exam document: Maple's name, what the document is from markAt on, and what it is about.
func pdfHead(p *pdfdoc.Pages, mark string, markAt int, about string) {
	p.Text(pdfdoc.MarginX, "Maple Online School", true, 18)
	p.Text(markAt, mark, true, 13)
	p.Next(18)
	p.Text(pdfdoc.MarginX, about, false, 10)
	p.Next(24)
	p.Rule()
	p.Next(12)
}

// pdfRows writes each label and its value, leaving out the ones with nothing to say.
func pdfRows(p *pdfdoc.Pages, rows [][2]string) {
	for _, row := range rows {
		if row[1] == "" {
			continue
		}
		p.Text(pdfdoc.MarginX, row[0], false, 10)
		p.Text(pdfdoc.MarginX+passLabel, row[1], true, 11)
		p.Next(20)
	}
	p.Next(4)
	p.Rule()
	p.Next(12)
}

func passDocument(a application, exam string) []byte {
	p := pdfdoc.New()
	x := pdfdoc.MarginX
	pdfHead(p, "APPOINTMENT PASS", passMark, "National exam registration: visit in person")
	room := a.visitLocation
	if room == a.SchoolName {
		room = ""
	}
	rows := [][2]string{
		{"Date", longDay(*a.visitStarts)},
		{"Time", clock(*a.visitStarts) + " – " + clock(*a.visitEnds) + " EAT"},
		{"Where", withNumber(a.SchoolName, a.CentreNumber)},
		{"", joined(a.visitOffice, room)},
		{"Candidate", a.LearnerName},
		{"Application reference", a.Reference},
		{"Candidate type", candidateType(a)},
		{"Examination", fmt.Sprintf("%s (%s)", a.Exam, exam)},
		{"Exam year", fmt.Sprint(a.Year)},
	}
	if a.Sitting != nil {
		rows = append(rows, [2]string{"Exam sitting venue", joined(withNumber(a.Sitting.Name, a.Sitting.Code), a.Sitting.Hall)})
	}
	pdfRows(p, rows)
	p.Text(x, "What to bring", true, 11)
	p.Next(pdfdoc.LineGap)
	for _, line := range []string{"Your original, valid identification document.", "The originals of the documents you sent with your application.", "Your application reference, " + a.Reference + "."} {
		p.Text(x, "•  "+line, false, 10)
		p.Next(pdfdoc.LineGap)
	}
	p.Next(14)
	if bars, ok := code39(a.Reference); ok {
		at := float64(x)
		for i, units := range bars {
			width := float64(units) * passBarWidth
			if i%2 == 0 {
				p.Bar(at, width, passBarDepth)
			}
			at += width
		}
		p.Next(passBarDepth + 14)
		p.Text(x, a.Reference, true, 10)
		p.Next(28)
	}
	p.Text(x, "This pass is for a visit to check your documents. It is not official registration with the examination board,", false, 9)
	p.Next(12)
	p.Text(x, "and it does not admit or enrol you at the school.", false, 9)
	return p.Bytes()
}

// joined is the parts that say something, apart by commas.
func joined(parts ...string) string {
	out := []string{}
	for _, s := range parts {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return strings.Join(out, ", ")
}
