package rosterimport

// Reading the Roster Manager: the open import with each row's status worked out now, its summary (the rows Maple
// holds plus those brought forward), the school's finished imports and the templates.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// recentDays is how far back the page lists finished imports.
const recentDays = 120

// The audiences a roster lists, and the school role each is invited as (students are added, not invited).
const (
	AudienceStudents = "students"
	AudienceTeachers = "teachers"
	AudienceParents  = "parents"
)

var inviteRoles = map[string]string{AudienceTeachers: "subject_teacher", AudienceParents: "parent"}

// Template is a blank roster for one audience, with the headings Maple reads.
type Template struct {
	Audience string   `json:"audience"`
	Name     string   `json:"name"`
	File     string   `json:"file"`
	Columns  []string `json:"columns"`
}

var templates = []Template{
	{AudienceStudents, "Student Roster Template (CSV)", "student-roster-template.csv",
		[]string{"First Name", "Last Name", "Date of Birth", "Gender", "Class", "Parent Phone", "Parent Email", "Admission No."}},
	{AudienceTeachers, "Teacher Roster Template (CSV)", "teacher-roster-template.csv", []string{"First Name", "Last Name", "Phone", "Email"}},
	{AudienceParents, "Parent Roster Template (CSV)", "parent-roster-template.csv", []string{"First Name", "Last Name", "Phone", "Email"}},
}

type mappingView struct {
	Column   string `json:"column"`
	Field    string `json:"field"`
	Detected string `json:"detected"`
}

type summaryView struct {
	Total      int `json:"total"`
	Ready      int `json:"ready"`
	Review     int `json:"review"`
	Duplicates int `json:"duplicates"`
	Missing    int `json:"missing"`
}

type rowView struct {
	N         int32  `json:"n"`
	First     string `json:"first"`
	Last      string `json:"last"`
	Class     string `json:"class"`
	Birth     string `json:"birth"`
	Gender    string `json:"gender"`
	Phone     string `json:"phone"`
	Email     string `json:"email"`
	Admission string `json:"admission"`
	Status    string `json:"status"`
	// Problems is everything to put right before the row is imported.
	Problems []Problem `json:"problems"`
}

type openView struct {
	ID        int64         `json:"id"`
	Audience  string        `json:"audience"`
	FileName  string        `json:"file_name"`
	FileBytes int64         `json:"file_bytes"`
	CreatedAt time.Time     `json:"created_at"`
	Mapping   []mappingView `json:"mapping"`
	Summary   summaryView   `json:"summary"`
	Rows      []rowView     `json:"rows"`
	Imported  int           `json:"imported"`
}

type recentView struct {
	ID          int64     `json:"id"`
	FileName    string    `json:"file_name"`
	Audience    string    `json:"audience"`
	CompletedAt time.Time `json:"completed_at"`
	Imported    int32     `json:"imported"`
	Errors      int32     `json:"errors"`
}

type pageView struct {
	Open      *openView    `json:"open"`
	Recent    []recentView `json:"recent"`
	Fields    []string     `json:"fields"`
	Templates []Template   `json:"templates"`
}

func (h *Handler) readPage(ctx context.Context, school int64) (pageView, error) {
	p := pageView{Recent: []recentView{}, Fields: Fields, Templates: templates}
	imp, err := h.q.OpenRosterImport(ctx, school)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return p, fmt.Errorf("open import: %w", err)
	default:
		read, err := readImport(ctx, h.q, imp)
		if err != nil {
			return p, err
		}
		v := read.view()
		p.Open = &v
	}
	since := h.now().AddDate(0, 0, -recentDays)
	done, err := h.q.RecentRosterImports(ctx, dbgen.RecentRosterImportsParams{SchoolID: school, Since: pgtype.Timestamptz{Time: since, Valid: true}})
	if err != nil {
		return p, fmt.Errorf("recent imports: %w", err)
	}
	for _, d := range done {
		p.Recent = append(p.Recent, recentView{ID: d.ID, FileName: d.FileName, Audience: d.Audience, CompletedAt: d.CompletedAt.Time, Imported: d.ImportedCount, Errors: d.ErrorCount})
	}
	return p, nil
}

// row is one row of an import, read through the mapping, with its status now.
type row struct {
	dbgen.RosterImportRow
	person Person
	fixes  map[string]string
	status string
	// problems is what is wrong with a row still to be imported.
	problems []Problem
}

// readImport is an import with every row read and given its status.
type importRead struct {
	imp      dbgen.RosterImport
	columns  []string
	detected []string
	mapping  []string
	rows     []row
}

func readImport(ctx context.Context, q *dbgen.Queries, imp dbgen.RosterImport) (importRead, error) {
	out := importRead{imp: imp}
	for _, part := range []struct {
		raw  []byte
		into *[]string
	}{{imp.Columns, &out.columns}, {imp.Detected, &out.detected}, {imp.Mapping, &out.mapping}} {
		if err := json.Unmarshal(part.raw, part.into); err != nil {
			return out, fmt.Errorf("import %d: %w", imp.ID, err)
		}
	}
	stored, err := q.RosterImportRows(ctx, imp.ID)
	if err != nil {
		return out, fmt.Errorf("import rows: %w", err)
	}
	matches, err := schoolMatches(ctx, q, imp.SchoolID, imp.Audience)
	if err != nil {
		return out, err
	}
	classes, err := namesOf(ctx, q, imp.SchoolID)
	if err != nil {
		return out, err
	}
	for _, s := range stored {
		r, err := readRow(s, out.mapping)
		if err != nil {
			return out, err
		}
		if r.State == "pending" {
			r.problems = r.person.Problems(imp.Audience, classes, time.Now())
			r.status = r.person.Status(matches.has(imp.Audience, r.person), r.problems)
		}
		if r.State != "removed" {
			matches.add(imp.Audience, r.person)
		}
		out.rows = append(out.rows, r)
	}
	return out, nil
}

func readRow(s dbgen.RosterImportRow, mapping []string) (row, error) {
	var raw []string
	fixes := map[string]string{}
	if err := json.Unmarshal(s.Raw, &raw); err != nil {
		return row{}, fmt.Errorf("row %d: %w", s.N, err)
	}
	if err := json.Unmarshal(s.Fixes, &fixes); err != nil {
		return row{}, fmt.Errorf("row %d fixes: %w", s.N, err)
	}
	return row{RosterImportRow: s, person: PersonFrom(mapping, raw, fixes), fixes: fixes}, nil
}

// pending is the row with number n that is still to be imported.
func (ir importRead) pending(n int32) (row, bool) {
	for _, r := range ir.rows {
		if r.N == n && r.State == "pending" {
			return r, true
		}
	}
	return row{}, false
}

func (ir importRead) view() openView {
	v := openView{
		ID: ir.imp.ID, Audience: ir.imp.Audience, FileName: ir.imp.FileName, FileBytes: ir.imp.FileBytes, CreatedAt: ir.imp.CreatedAt.Time,
		Mapping: []mappingView{}, Rows: []rowView{},
		Summary: summaryView{Total: int(ir.imp.TotalRows), Ready: int(ir.imp.BfReady), Review: int(ir.imp.BfReview), Duplicates: int(ir.imp.BfDuplicates)},
	}
	for i, c := range ir.columns {
		v.Mapping = append(v.Mapping, mappingView{Column: c, Field: at(ir.mapping, i), Detected: at(ir.detected, i)})
	}
	for _, r := range ir.rows {
		if r.State == "imported" {
			v.Imported++
		}
		if r.State != "pending" {
			continue
		}
		switch r.status {
		case StatusReady:
			v.Summary.Ready++
		case StatusNoEmail, StatusCheck:
			v.Summary.Review++
		case StatusDuplicate:
			v.Summary.Duplicates++
		case StatusMissing:
			v.Summary.Missing++
			continue
		}
		p := r.person
		v.Rows = append(v.Rows, rowView{N: r.N, First: p.First, Last: p.Last, Class: p.Class, Birth: p.Birth, Gender: p.Gender,
			Phone: p.Phone, Email: p.Email, Admission: p.Admission, Status: r.status, Problems: r.problems})
	}
	return v
}

func at(list []string, i int) string {
	if i < len(list) {
		return list[i]
	}
	return FieldSkip
}

// matches is who is already at the school (and earlier in the import), to tell a duplicate: a learner by name and
// birthday or by admission number; a teacher or parent by email.
type matches struct {
	learners, admissions, emails map[string]bool
}

func schoolMatches(ctx context.Context, q *dbgen.Queries, school int64, audience string) (matches, error) {
	m := matches{learners: map[string]bool{}, admissions: map[string]bool{}, emails: map[string]bool{}}
	if audience != AudienceStudents {
		emails, err := q.SchoolMemberEmails(ctx, school)
		if err != nil {
			return m, fmt.Errorf("school emails: %w", err)
		}
		for _, e := range emails {
			m.emails[e] = true
		}
		return m, nil
	}
	learners, err := q.SchoolLearnersForRoster(ctx, school)
	if err != nil {
		return m, fmt.Errorf("school learners: %w", err)
	}
	for _, l := range learners {
		if l.DateOfBirth.Valid {
			m.learners[l.Name+"|"+l.DateOfBirth.Time.Format(isoDate)] = true
		}
		if l.Admission != "" {
			m.admissions[l.Admission] = true
		}
	}
	return m, nil
}

func learnerKey(p Person) string {
	if _, ok := p.ISOBirthDate(); !ok {
		return ""
	}
	return strings.ToLower(p.FullName()) + "|" + p.Birth
}

func (m matches) has(audience string, p Person) bool {
	if audience != AudienceStudents {
		return p.Email != "" && m.emails[p.Email]
	}
	key := learnerKey(p)
	return (key != "" && m.learners[key]) || (p.Admission != "" && m.admissions[p.Admission])
}

func (m matches) add(audience string, p Person) {
	if audience != AudienceStudents {
		if p.Email != "" {
			m.emails[p.Email] = true
		}
		return
	}
	if key := learnerKey(p); key != "" {
		m.learners[key] = true
	}
	if p.Admission != "" {
		m.admissions[p.Admission] = true
	}
}
