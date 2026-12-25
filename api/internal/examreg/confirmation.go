package examreg

// The confirmation a candidate keeps (Edwin's mockup 14): only once the school has recorded the board's evidence, with
// that evidence, where they registered and sit, and the papers of their subjects.

import (
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

// evidenceName is what the board's evidence is called on the confirmation.
var evidenceName = map[string]string{
	"index_number": "Candidate number", "registration_receipt": "Board's receipt", "board_letter": "Board's letter",
}

type boardExam struct {
	name, board string
}

// confirmation is GET /national-exams/applications/{app}/confirmation/, the learner's own confirmed registration.
func (h *Handler) confirmation(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	a, err := scanApp(h.pool.QueryRow(r.Context(), appSelect+" WHERE a.id = $1 AND a.learner_id = $2", app, me))
	if err != nil {
		fail(w, r, err)
		return
	}
	if !a.Official {
		fail(w, r, conflict("Your confirmation is ready once the school records the examination board's evidence."))
		return
	}
	var exam boardExam
	if err := h.pool.QueryRow(r.Context(), `SELECT name, board_name FROM national_exam_types WHERE code = $1`, a.Exam).Scan(&exam.name, &exam.board); err != nil {
		fail(w, r, fmt.Errorf("examination: %w", err))
		return
	}
	papers, err := h.papersOf(r.Context(), app)
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s-confirmation.pdf"`, a.Reference))
	_, _ = w.Write(confirmationDocument(a, exam, papers))
}

func confirmationDocument(a application, exam boardExam, papers []paper) []byte {
	p := pdfdoc.New()
	pdfHead(p, "REGISTRATION CONFIRMED", confirmedMark, "National exam registration")
	kind, _ := a.Evidence["kind"].(string)
	ref, _ := a.Evidence["ref"].(string)
	rows := [][2]string{
		{"Candidate", a.LearnerName},
		{evidenceName[kind], ref},
		{"Date of birth", bornOn(a.Personal)},
		{"Examination", fmt.Sprintf("%s %d (%s)", a.Exam, a.Year, exam.name)},
		{"Examination board", exam.board},
		{"Candidate type", candidateType(a)},
		{"Maple reference", a.Reference},
		{"Registration centre", withNumber(a.SchoolName, a.CentreNumber)},
	}
	if a.Sitting != nil {
		rows = append(rows, [2]string{"Exam sitting centre", joined(withNumber(a.Sitting.Name, a.Sitting.Code), a.Sitting.Hall)}, [2]string{"", a.Sitting.Address})
	}
	if at, _ := a.Evidence["confirmed_at"].(*time.Time); at != nil {
		rows = append(rows, [2]string{"Confirmed", longDay(*at)})
	}
	pdfRows(p, rows)
	pdfPapers(p, papers)
	p.Next(12)
	for _, line := range []string{
		"The school named above recorded the examination board's evidence of this registration on Maple. The board's own",
		"documents are the proof of registration. This confirmation does not admit or enrol you at the school.",
	} {
		p.Text(pdfdoc.MarginX, line, false, 9)
		p.Next(12)
	}
	return p.Bytes()
}

func pdfPapers(p *pdfdoc.Pages, papers []paper) {
	if len(papers) == 0 {
		return
	}
	x := pdfdoc.MarginX
	line := func(day, name, hours string, bold bool) {
		p.Text(x, day, bold, 10)
		p.Text(x+passLabel, name, bold, 10)
		p.Text(x+paperHours, hours, bold, 10)
		p.Next(pdfdoc.LineGap)
	}
	line("Date", "Paper", "Time (EAT)", true)
	for _, x := range papers {
		day, err := time.Parse(time.DateOnly, x.SitsOn)
		if err != nil {
			continue
		}
		line(day.Format("Mon, 2 Jan 2006"), x.Name, x.Starts+" – "+x.Ends, false)
	}
}

// bornOn is the date of birth the candidate gave, in words, or nothing.
func bornOn(personal json.RawMessage) string {
	var x struct {
		Born string `json:"date_of_birth"`
	}
	_ = json.Unmarshal(personal, &x)
	day, err := time.Parse(time.DateOnly, x.Born)
	if err != nil {
		return ""
	}
	return day.Format("2 January 2006")
}
