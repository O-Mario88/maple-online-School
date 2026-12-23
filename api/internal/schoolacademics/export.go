package schoolacademics

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"strings"
)

// The Export Structure sheet: the school's whole structure as one CSV, a section after another. It carries counts
// only, never a learner's name.

func (h *Handler) export(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	p, err := h.load(r.Context(), h.pool, school, positive(r.URL.Query().Get("year")))
	if err != nil {
		fail(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="school-%d-academic-structure.csv"`, school))
	out := csv.NewWriter(w)
	for _, row := range sheet(p) {
		for i, cell := range row {
			row[i] = safeCell(cell)
		}
		_ = out.Write(row)
	}
	out.Flush()
}

// safeCell keeps a spreadsheet from reading a cell as a formula.
func safeCell(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}

func yesNo(b bool) string {
	if b {
		return "Yes"
	}
	return "No"
}

func sheet(p Page) [][]string {
	rows := [][]string{{p.School.Name, "Academic structure"}, {}}
	rows = append(rows, []string{"Campuses"}, []string{"Campus", "Location", "Type", "Day or boarding", "Main", "Active", "Learners"})
	for _, c := range p.Campuses {
		rows = append(rows, []string{c.Name, c.District, c.SchoolType, c.Boarding, yesNo(c.IsMain), yesNo(c.IsActive), strconv.Itoa(c.Enrolled)})
	}
	rows = append(rows, []string{}, []string{"Academic years"}, []string{"Year", "Starts", "Ends", "Status", "Terms"})
	for _, y := range p.Years {
		rows = append(rows, []string{y.Name, y.StartDate, y.EndDate, y.Status, strconv.Itoa(y.Terms)})
	}
	rows = append(rows, []string{}, []string{"Terms"}, []string{"Term", "Starts", "Ends", "Status", "Breaks"})
	for _, t := range p.Terms {
		breaks := []string{}
		for _, b := range t.Breaks {
			breaks = append(breaks, fmt.Sprintf("%s (%s to %s)", b.Name, b.StartDate, b.EndDate))
		}
		rows = append(rows, []string{t.Name, t.StartDate, t.EndDate, t.Status, strings.Join(breaks, "; ")})
	}
	rows = append(rows, []string{}, []string{"Grade streams"}, []string{"Stream", "Class", "Class teacher", "Campus", "Pathway", "Seats", "Learners", "Active"})
	for _, s := range p.Streams {
		seats := ""
		if s.Capacity != nil {
			seats = strconv.Itoa(*s.Capacity)
		}
		rows = append(rows, []string{s.Name, s.ClassLevel, s.Teacher, s.Campus, s.Pathway, seats, strconv.Itoa(s.Enrolled), yesNo(s.IsActive)})
	}
	rows = append(rows, []string{}, []string{"Subject matrix"}, []string{"Subject", "Code", "Department", "Class", "Status", "Periods a week"})
	for _, s := range p.Subjects {
		for _, c := range s.Cells {
			if c.Status == cellNone {
				continue
			}
			rows = append(rows, []string{s.Name, s.Code, s.Department, c.ClassLevel, c.Status, strconv.Itoa(c.Periods)})
		}
	}
	rows = append(rows, []string{}, []string{"Grading scales"}, []string{"Scale", "Level", "Type", "Pass mark", "In use", "Grade", "From", "To", "Description"})
	for _, s := range p.Scales {
		for _, b := range s.Bands {
			rows = append(rows, []string{s.Name, s.Level, s.Kind, strconv.Itoa(s.PassMark), yesNo(s.IsActive), b.Label, strconv.Itoa(b.Min), strconv.Itoa(b.Max), b.Descriptor})
		}
	}
	rows = append(rows, []string{}, []string{"Competency frameworks"}, []string{"Framework", "Whose", "Achievement levels", "Marks", "In use", "Area", "Description"})
	for _, f := range p.Frameworks {
		for _, a := range f.Areas {
			rows = append(rows, []string{f.Name, f.Source, strings.Join(f.Levels, "; "), strings.Join(f.UsedFor, "; "), yesNo(f.IsActive), a.Name, a.Description})
		}
	}
	return rows
}
