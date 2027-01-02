package schoolreportcards

import (
	"context"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/reportrights"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
	"github.com/jackc/pgx/v5"
)

const (
	maxMarks       = 500
	maxComment     = 300
	maxImportBytes = 256 << 10
)

// markIn is one learner's mark out of 100 and the teacher's comment. A comment left out keeps the one that is there.
type markIn struct {
	Student int64    `json:"student"`
	Mark    *float64 `json:"mark"`
	Comment *string  `json:"comment"`
}

type marksIn struct {
	Term    int64    `json:"term"`
	Class   int64    `json:"class"`
	Subject int64    `json:"subject"`
	Marks   []markIn `json:"marks"`
}

// savedJSON is how many marks were saved, and whether a changed one took the class's approvals back.
type savedJSON struct {
	Saved    int  `json:"saved"`
	Reopened bool `json:"reopened"`
}

// saveMarks is PUT marks/: the subject's marks for some or all of the class, all or none.
func (h *Handler) saveMarks(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "save marks", err)
		return
	}
	var in marksIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		answer(w, "save marks", invalid("Send the term, class, subject and marks."))
		return
	}
	var out savedJSON
	err = h.change(r.Context(), in.Class, func(tx pgx.Tx) error {
		var err error
		out, err = v.save(r.Context(), tx, in)
		return err
	})
	if err != nil {
		answer(w, "save marks", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// save checks the viewer may mark the subject in the class and that every learner is in it, then upserts the marks. A mark
// changed after the term was approved takes the approvals back.
func (v viewer) save(ctx context.Context, tx pgx.Tx, in marksIn) (savedJSON, error) {
	out := savedJSON{Saved: len(in.Marks)}
	if len(in.Marks) == 0 || len(in.Marks) > maxMarks {
		return out, invalid(fmt.Sprintf("Send between 1 and %d marks.", maxMarks))
	}
	for _, m := range in.Marks {
		if m.Mark == nil || *m.Mark < 0 || *m.Mark > 100 {
			return out, invalid("Each mark is out of 100.")
		}
		if m.Comment != nil && len(*m.Comment) > maxComment {
			return out, invalid(fmt.Sprintf("Keep each comment under %d characters.", maxComment))
		}
	}
	if err := v.classAt(ctx, tx, in.Class, in.Term); err != nil {
		return out, err
	}
	learners := make([]int64, len(in.Marks))
	for i, m := range in.Marks {
		learners[i] = m.Student
	}
	if err := schoolterm.OpenFor(ctx, tx, in.Term, in.Subject, learners); err != nil {
		return out, err
	}
	role, err := v.in(ctx, tx, in.Class, in.Term)
	if err != nil {
		return out, err
	}
	taught, err := subjects(ctx, tx, in.Class, in.Term)
	if err != nil {
		return out, err
	}
	if !hasSubject(taught, in.Subject) {
		return out, errNoSubject
	}
	if !role.marks(in.Subject) {
		return out, errNotYours
	}
	parts, err := byHome(ctx, tx, in)
	if err != nil {
		return out, err
	}
	graded, err := scaleFor(ctx, tx, in.Class)
	if err != nil {
		return out, err
	}
	change := reportrights.Change{Class: in.Class, Term: in.Term, By: v.id}
	for _, part := range parts {
		learners, err := v.savePart(ctx, tx, part, graded)
		if err != nil {
			return out, err
		}
		change.Learners = append(change.Learners, learners...)
	}
	if len(change.Learners) == 0 {
		return out, nil
	}
	out.Reopened, err = reportrights.Reopen(ctx, tx, change)
	return out, err
}

// byHome splits the marks by the class each is kept in, so a mark entered from a stream is the one its subject's class has.
func byHome(ctx context.Context, tx pgx.Tx, in marksIn) ([]marksIn, error) {
	at, err := homes(ctx, tx, in.Class, in.Term, in.Subject)
	if err != nil {
		return nil, err
	}
	var out []marksIn
	for _, m := range in.Marks {
		home, takes := at[m.Student]
		if !takes {
			return nil, errNotEnroled
		}
		i := slices.IndexFunc(out, func(p marksIn) bool { return p.Class == home })
		if i < 0 {
			i = len(out)
			out = append(out, marksIn{Term: in.Term, Class: home, Subject: in.Subject})
		}
		out[i].Marks = append(out[i].Marks, m)
	}
	return out, nil
}

// savePart upserts marks kept in one class, and is the learners whose mark changed.
func (v viewer) savePart(ctx context.Context, tx pgx.Tx, in marksIn, graded scale) ([]int64, error) {
	if err := v.mayComment(ctx, tx, in); err != nil {
		return nil, err
	}
	if err := oneMark(ctx, tx, in); err != nil {
		return nil, err
	}
	var changed []int64
	for _, m := range in.Marks {
		var enrolled, published, same bool
		if err := tx.QueryRow(ctx, `SELECT
			  EXISTS (SELECT 1 FROM classes_classenrollment WHERE enrolled_class_id = $1 AND student_id = $2 AND status = 'active'),
			  EXISTS (SELECT 1 FROM grading_reportcard WHERE student_id = $2 AND term_id = $3 AND is_published),
			  EXISTS (SELECT 1 FROM grading_subjectgrade WHERE student_id = $2 AND assigned_class_id = $1 AND term_id = $3 AND subject_id = $4
			    AND total_score = $5::numeric(5,2))`,
			in.Class, m.Student, in.Term, in.Subject, *m.Mark).Scan(&enrolled, &published, &same); err != nil {
			return nil, fmt.Errorf("the learner: %w", err)
		}
		if !enrolled {
			return nil, errNotEnroled
		}
		if published {
			return nil, errPublished
		}
		if !same {
			changed = append(changed, m.Student)
		}
		g := graded.grade(*m.Mark)
		if _, err := tx.Exec(ctx, `INSERT INTO grading_subjectgrade (student_id, assigned_class_id, term_id, subject_id,
			  formative_score, summative_score, total_score, grade_letter, descriptor, teacher_remarks, finalized_by_id, finalized_at)
			VALUES ($1, $2, $3, $4, 0, $5, $5, $6, $7, nullif($8, ''), $9, now())
			ON CONFLICT (student_id, assigned_class_id, term_id, subject_id) WHERE subject_id IS NOT NULL DO UPDATE
			SET formative_score = CASE WHEN grading_subjectgrade.total_score = EXCLUDED.total_score THEN grading_subjectgrade.formative_score ELSE 0 END,
			    summative_score = CASE WHEN grading_subjectgrade.total_score = EXCLUDED.total_score THEN grading_subjectgrade.summative_score ELSE EXCLUDED.summative_score END,
			    in_parts = grading_subjectgrade.in_parts AND grading_subjectgrade.total_score = EXCLUDED.total_score, total_score = EXCLUDED.total_score, grade_letter = EXCLUDED.grade_letter,
			    descriptor = EXCLUDED.descriptor,
			    teacher_remarks = CASE WHEN $10 THEN EXCLUDED.teacher_remarks ELSE grading_subjectgrade.teacher_remarks END,
			    finalized_by_id = EXCLUDED.finalized_by_id, finalized_at = now()`,
			m.Student, in.Class, in.Term, in.Subject, *m.Mark, g.letter, g.descriptor, said(m.Comment), v.id, m.Comment != nil); err != nil {
			return nil, fmt.Errorf("save the mark: %w", err)
		}
	}
	return changed, nil
}

// oneMark takes in a mark the subject's teacher entered in parts, so the learner has one mark in the subject.
func oneMark(ctx context.Context, tx pgx.Tx, in marksIn) error {
	own, err := reportrights.OwnSubject(ctx, tx, in.Class)
	if err != nil || own != in.Subject {
		return err
	}
	learners := make([]int64, len(in.Marks))
	for i, m := range in.Marks {
		learners[i] = m.Student
	}
	return reportrights.OneMark(ctx, tx, in.Class, in.Term, in.Subject, learners)
}

// said is a comment as it is kept, empty when there is none.
func said(comment *string) string {
	if comment == nil {
		return ""
	}
	return strings.TrimSpace(*comment)
}

// mayComment refuses a teacher's comment on a learner they did not support in the subject this term (Edwin, 30 Dec
// 2026). A leader may enter one for the teacher, and a comment sent back as it stands is no new one.
func (v viewer) mayComment(ctx context.Context, tx pgx.Tx, in marksIn) error {
	if v.leader {
		return nil
	}
	var learners []int64
	for _, m := range in.Marks {
		if m.Comment == nil {
			continue
		}
		var stands string
		err := tx.QueryRow(ctx, `SELECT coalesce(teacher_remarks, '') FROM grading_subjectgrade
			WHERE student_id = $1 AND assigned_class_id = $2 AND term_id = $3 AND subject_id = $4`, m.Student, in.Class, in.Term, in.Subject).Scan(&stands)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("the comment as it stands: %w", err)
		}
		if said(m.Comment) != stands {
			learners = append(learners, m.Student)
		}
	}
	if len(learners) == 0 {
		return nil
	}
	supported, err := reportrights.Supported(ctx, tx, reportrights.Scope{Teacher: v.id, Class: in.Class, Subject: in.Subject, Term: in.Term}, learners)
	if err != nil {
		return err
	}
	for _, id := range learners {
		if !supported[id] {
			return errNotSupported
		}
	}
	return nil
}

// classAt checks the class and term are the school's.
func (v viewer) classAt(ctx context.Context, tx pgx.Tx, class, term int64) error {
	var classOK, termOK bool
	if err := tx.QueryRow(ctx, `SELECT
		  EXISTS (SELECT 1 FROM classes_class WHERE id = $1 AND institution_id = $3),
		  EXISTS (SELECT 1 FROM scheduling_academicterm WHERE id = $2 AND institution_id = $3)`, class, term, v.school).Scan(&classOK, &termOK); err != nil {
		return fmt.Errorf("the class and term: %w", err)
	}
	if !classOK {
		return errNoClass
	}
	if !termOK {
		return errNoTerm
	}
	return nil
}

func hasSubject(all []subjectJSON, id int64) bool {
	for _, s := range all {
		if s.ID == id {
			return true
		}
	}
	return false
}

type importIn struct {
	Term    int64  `json:"term"`
	Class   int64  `json:"class"`
	Subject int64  `json:"subject"`
	CSV     string `json:"csv"`
}

// importMarks is POST marks/import/: a spreadsheet of admission numbers or names with marks, saved all or none.
func (h *Handler) importMarks(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "import marks", err)
		return
	}
	var in importIn
	if err := httpx.DecodeJSON(r, &in); err != nil || len(in.CSV) > maxImportBytes {
		answer(w, "import marks", invalid("Send the term, class, subject and the spreadsheet as CSV, up to 256 KB."))
		return
	}
	var out savedJSON
	err = h.change(r.Context(), in.Class, func(tx pgx.Tx) error {
		if err := v.classAt(r.Context(), tx, in.Class, in.Term); err != nil {
			return err
		}
		// Only the roster's names and admission numbers are read here; the marks are graded when they are saved.
		roster, err := learners(r.Context(), tx, in.Class, in.Term, in.Subject, mapleScale(false))
		if err != nil {
			return err
		}
		marks, err := readCSV(in.CSV, roster)
		if err != nil {
			return err
		}
		out, err = v.save(r.Context(), tx, marksIn{Term: in.Term, Class: in.Class, Subject: in.Subject, Marks: marks})
		return err
	})
	if err != nil {
		answer(w, "import marks", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// csvColumns says which column holds each field; -1 where the sheet has none.
type csvColumns struct{ admission, name, mark, comment int }

func columnsOf(header []string) (csvColumns, error) {
	c := csvColumns{-1, -1, -1, -1}
	for i, h := range header {
		switch k := strings.ToLower(strings.TrimSpace(h)); {
		case strings.HasPrefix(k, "adm"):
			c.admission = i
		case strings.Contains(k, "name"):
			c.name = i
		case strings.HasPrefix(k, "mark") || k == "score":
			c.mark = i
		case strings.HasPrefix(k, "comment") || strings.HasPrefix(k, "remark"):
			c.comment = i
		}
	}
	if c.mark < 0 || (c.admission < 0 && c.name < 0) {
		return c, invalid("The first row must name an Admission No or Name column and a Mark column.")
	}
	return c, nil
}

func cell(row []string, i int) string {
	if i >= 0 && i < len(row) {
		return strings.TrimSpace(row[i])
	}
	return ""
}

// readCSV reads a header row naming the admission number or name column and the mark column (and optionally a
// comment), then one learner a row. A row that names no learner in the class, or no mark out of 100, refuses the file.
func readCSV(text string, roster []learnerJSON) ([]markIn, error) {
	rd := csv.NewReader(strings.NewReader(text))
	rd.FieldsPerRecord = -1
	rd.TrimLeadingSpace = true
	header, err := rd.Read()
	if err != nil {
		return nil, invalid("The spreadsheet is empty.")
	}
	col, err := columnsOf(header)
	if err != nil {
		return nil, err
	}
	byAdm, byName := map[string]int64{}, map[string][]int64{}
	for _, l := range roster {
		if l.Admission != "" {
			byAdm[strings.ToLower(l.Admission)] = l.ID
		}
		k := strings.ToLower(l.Name)
		byName[k] = append(byName[k], l.ID)
	}
	var out []markIn
	for line := 2; ; line++ {
		row, err := rd.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, invalid(fmt.Sprintf("Row %d can't be read.", line))
		}
		student, ok := byAdm[strings.ToLower(cell(row, col.admission))]
		if !ok {
			if ids := byName[strings.ToLower(cell(row, col.name))]; len(ids) == 1 {
				student, ok = ids[0], true
			}
		}
		if !ok {
			return nil, invalid(fmt.Sprintf("Row %d names no learner in this class.", line))
		}
		mark, err := strconv.ParseFloat(cell(row, col.mark), 64)
		if err != nil || mark < 0 || mark > 100 {
			return nil, invalid(fmt.Sprintf("Row %d needs a mark out of 100.", line))
		}
		in := markIn{Student: student, Mark: &mark}
		if words := cell(row, col.comment); words != "" {
			in.Comment = &words
		}
		out = append(out, in)
	}
	if len(out) == 0 {
		return nil, invalid("The spreadsheet has no marks.")
	}
	return out, nil
}

// exportMarks is GET marks.csv: the subject's marks for the class this term.
func (h *Handler) exportMarks(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "export marks", err)
		return
	}
	var out pageJSON
	err = h.read(r.Context(), func(tx pgx.Tx) error {
		if err := v.classAt(r.Context(), tx, queryID(r, "class"), queryID(r, "term")); err != nil {
			return err
		}
		return v.fill(r.Context(), tx, &out, queryID(r, "term"), queryID(r, "class"), queryID(r, "subject"))
	})
	if err == nil && (out.Subject == nil || out.Subject.ID != queryID(r, "subject")) {
		err = errNoSubject
	}
	if err != nil {
		answer(w, "export marks", err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s %s marks.csv"`, safeName(out.Class.Name), safeName(out.Subject.Name)))
	cw := csv.NewWriter(w)
	_ = cw.Write([]string{"Admission No", "Name", "Mark", "Grade", "Status", "Comment"})
	for _, l := range out.Learners {
		mark := ""
		if l.Mark != nil {
			mark = strconv.FormatFloat(*l.Mark, 'f', -1, 64)
		}
		_ = cw.Write([]string{csvSafe(l.Admission), csvSafe(l.Name), mark, l.Grade, statusWords[l.Status], csvSafe(l.Comment)})
	}
	cw.Flush()
}

var statusWords = map[string]string{statusSubmitted: "Submitted", statusPending: "Pending", statusNeedsReview: "Needs Review"}

// csvSafe keeps a spreadsheet from reading a cell as a formula.
func csvSafe(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}

// safeName keeps a name usable inside the download's quoted file name.
func safeName(s string) string {
	return strings.Map(func(r rune) rune {
		if r == '"' || r == '\\' || r < ' ' {
			return -1
		}
		return r
	}, s)
}
