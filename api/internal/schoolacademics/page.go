package schoolacademics

import (
	"context"
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/mastery"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// Page is everything the Academic Structure page draws.
type Page struct {
	School           School         `json:"school"`
	Year             int64          `json:"year"`
	Years            []Year         `json:"years"`
	Campuses         []Campus       `json:"campuses"`
	Terms            []Term         `json:"terms"`
	Levels           []Level        `json:"levels"`
	Streams          []Stream       `json:"streams"`
	SubjectClasses   []SubjectClass `json:"subject_classes"`
	Subjects         []Subject      `json:"subjects"`
	Scales           []Scale        `json:"scales"`
	MasteryThreshold int            `json:"mastery_threshold"`
	Frameworks       []Framework    `json:"frameworks"`
	Teachers         []Person       `json:"teachers"`
}

// School names the school and its curriculum's publisher (NCDC, KICD).
type School struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Country   string `json:"country"`
	Authority string `json:"authority"`
}

// Campus is one of the school's sites. Enrolled counts the learners in its streams; a stream with no campus counts
// at the main campus.
type Campus struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	District   string `json:"district"`
	SchoolType string `json:"school_type"`
	Boarding   string `json:"boarding"`
	IsMain     bool   `json:"is_main"`
	IsActive   bool   `json:"is_active"`
	Enrolled   int    `json:"enrolled"`
}

// Year is an academic year: current, upcoming or closed.
type Year struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	StartDate string `json:"start_date"`
	EndDate   string `json:"end_date"`
	Status    string `json:"status"`
	Terms     int    `json:"terms"`
}

// Term is a term of the year shown: active, completed or upcoming, with how far through it the school is.
type Term struct {
	ID        int64   `json:"id"`
	YearID    int64   `json:"year_id"`
	Name      string  `json:"name"`
	StartDate string  `json:"start_date"`
	EndDate   string  `json:"end_date"`
	Status    string  `json:"status"`
	Progress  int     `json:"progress"`
	Closed    bool    `json:"closed"`
	Breaks    []Break `json:"breaks"`
}

// Break is a holiday inside a term.
type Break struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	StartDate string `json:"start_date"`
	EndDate   string `json:"end_date"`
}

// Level is an education level the school teaches (Primary, O-Level, A-Level) with its classes.
type Level struct {
	ID      int64        `json:"id"`
	Name    string       `json:"name"`
	Label   string       `json:"label"`
	Range   string       `json:"range"`
	Classes []LevelClass `json:"classes"`
}

// LevelClass is a class of a level, such as S3.
type LevelClass struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// Stream is a form of a class, such as S3 East: its class teacher, seats and learners.
type Stream struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	ClassLevelID int64  `json:"class_level_id"`
	ClassLevel   string `json:"class_level"`
	LevelID      int64  `json:"level_id"`
	TeacherID    int64  `json:"teacher_id"`
	Teacher      string `json:"teacher"`
	Capacity     *int   `json:"capacity"`
	Enrolled     int    `json:"enrolled"`
	CampusID     *int64 `json:"campus_id"`
	Campus       string `json:"campus"`
	Pathway      string `json:"pathway"`
	IsActive     bool   `json:"is_active"`
}

// Subject is a row of the subject matrix. Name, Code and Department are the school's where it set them, else the
// curriculum's. Verification says, per education level, where the subject's material stands against the
// curriculum publisher's syllabus.
type Subject struct {
	ID             int64             `json:"id"`
	Name           string            `json:"name"`
	CurriculumName string            `json:"curriculum_name"`
	Code           string            `json:"code"`
	Department     string            `json:"department"`
	Verification   map[string]string `json:"verification"`
	Cells          []Cell            `json:"cells"`
}

// Cell is a subject in one class: core, elective, none (not offered) or arranged (for a learner who needs it).
// Locked cells follow the curriculum and can't be changed by a school.
type Cell struct {
	ClassLevelID int64  `json:"class_level_id"`
	ClassLevel   string `json:"class_level"`
	LevelID      int64  `json:"level_id"`
	Status       string `json:"status"`
	Locked       bool   `json:"locked"`
	Periods      int    `json:"periods"`
}

// Scale is a grading scale of the school's. PassMark is the ordinary pass mark, not Maple's mastery threshold.
type Scale struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	LevelID  *int64 `json:"level_id"`
	Level    string `json:"level"`
	PassMark int    `json:"pass_mark"`
	IsActive bool   `json:"is_active"`
	Bands    []Band `json:"bands"`
}

// Band is a grade of a scale, such as A for 80 to 90.
type Band struct {
	Label      string `json:"label"`
	Min        int    `json:"min"`
	Max        int    `json:"max"`
	Descriptor string `json:"descriptor"`
}

// Framework is a competency rubric framework. Source says whose it is: ncdc, maple or school.
type Framework struct {
	ID       int64    `json:"id"`
	Name     string   `json:"name"`
	Source   string   `json:"source"`
	LevelID  *int64   `json:"level_id"`
	Level    string   `json:"level"`
	Levels   []string `json:"levels"`
	UsedFor  []string `json:"used_for"`
	IsActive bool     `json:"is_active"`
	Areas    []Area   `json:"areas"`
}

// Area is a competency area of a framework, such as Relevance.
type Area struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

// Person is a member of staff who can be a class teacher. Checked says Maple has checked their profile, which a
// subject's teacher needs.
type Person struct {
	ID      int64  `json:"id"`
	Name    string `json:"name"`
	Checked bool   `json:"checked"`
}

const (
	yearCurrent, yearUpcoming, yearClosed    = "current", "upcoming", "closed"
	termActive, termCompleted, termUpcoming  = "active", "completed", "upcoming"
	cellCore, cellElective, cellNone, cellBy = "core", "elective", "none", "arranged"
	verified, adapted, awaiting              = "verified", "adapted", "awaiting"
)

// levelLabels are the names schools use for a level where they differ from the curriculum's.
var levelLabels = map[string]string{"Lower Secondary": "O-Level", "Advanced Secondary": "A-Level"}

func levelLabel(name string) string {
	if l, ok := levelLabels[name]; ok {
		return l
	}
	return name
}

// dayOf is the calendar day it is in Kampala at a moment, at midnight UTC, as the dates the database keeps.
func dayOf(t time.Time) time.Time {
	y, m, d := t.In(schoolday.Zone).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func (h *Handler) load(ctx context.Context, db dbgen.DBTX, school, year int64) (Page, error) {
	p := Page{MasteryThreshold: int(mastery.AssignmentMasteryPercent)}
	today := dayOf(h.now())
	if err := db.QueryRow(ctx, `SELECT id, name, country_code FROM institutions_institution WHERE id = $1`, school).
		Scan(&p.School.ID, &p.School.Name, &p.School.Country); err != nil {
		return p, fmt.Errorf("school: %w", err)
	}
	grid, err := curriculum.SchoolGrid(ctx, db, school)
	if err != nil {
		return p, err
	}
	if len(grid) > 0 {
		p.School.Authority = grid[0].Authority
	}
	p.Levels = levelsOf(grid)
	steps := []func() error{
		func() (err error) { p.Years, err = years(ctx, db, school, today); return },
		func() (err error) {
			p.Year = shownYear(p.Years, year)
			p.Terms, err = terms(ctx, db, school, p.Year, today)
			return
		},
		func() (err error) { p.Streams, err = streams(ctx, db, school); return },
		func() (err error) { p.SubjectClasses, err = subjectClasses(ctx, db, school); return },
		func() (err error) { p.Campuses, err = campuses(ctx, db, school); return },
		func() (err error) { p.Subjects, err = subjects(ctx, db, school, grid); return },
		func() (err error) { p.Scales, err = scales(ctx, db, school); return },
		func() (err error) { p.Frameworks, err = frameworks(ctx, db, school); return },
		func() (err error) { p.Teachers, err = staff(ctx, db, school); return },
	}
	for _, step := range steps {
		if err := step(); err != nil {
			return p, err
		}
	}
	return p, nil
}

// levelsOf groups a school's classes into the education levels it teaches, in class order.
func levelsOf(grid []curriculum.GridClass) []Level {
	out := []Level{}
	for _, c := range grid {
		i := slices.IndexFunc(out, func(l Level) bool { return l.ID == c.LevelID })
		if i < 0 {
			out = append(out, Level{ID: c.LevelID, Name: c.LevelName, Label: levelLabel(c.LevelName), Classes: []LevelClass{}})
			i = len(out) - 1
		}
		out[i].Classes = append(out[i].Classes, LevelClass{ID: c.ClassID, Name: c.ClassName})
	}
	for i, l := range out {
		out[i].Range = l.Classes[0].Name
		if n := len(l.Classes); n > 1 {
			out[i].Range = l.Classes[0].Name + "–" + l.Classes[n-1].Name
		}
	}
	return out
}

func years(ctx context.Context, db dbgen.DBTX, school int64, today time.Time) ([]Year, error) {
	rows, err := db.Query(ctx, `SELECT y.id, y.name, y.start_date, y.end_date, y.is_current,
		  (SELECT count(*) FROM scheduling_academicterm t WHERE t.academic_year_id = y.id)
		FROM school_academic_years y WHERE y.institution_id = $1 ORDER BY y.start_date DESC, y.id DESC`, school)
	if err != nil {
		return nil, fmt.Errorf("years: %w", err)
	}
	defer rows.Close()
	out := []Year{}
	for rows.Next() {
		var y Year
		var start, end time.Time
		var current bool
		if err := rows.Scan(&y.ID, &y.Name, &start, &end, &current, &y.Terms); err != nil {
			return nil, fmt.Errorf("year: %w", err)
		}
		y.StartDate, y.EndDate = start.Format(time.DateOnly), end.Format(time.DateOnly)
		switch {
		case current:
			y.Status = yearCurrent
		case start.After(today):
			y.Status = yearUpcoming
		default:
			y.Status = yearClosed
		}
		out = append(out, y)
	}
	return out, rows.Err()
}

// shownYear is the year asked for when it is the school's, else its current year, else its latest.
func shownYear(all []Year, asked int64) int64 {
	if slices.ContainsFunc(all, func(y Year) bool { return y.ID == asked }) {
		return asked
	}
	if i := slices.IndexFunc(all, func(y Year) bool { return y.Status == yearCurrent }); i >= 0 {
		return all[i].ID
	}
	if len(all) > 0 {
		return all[0].ID
	}
	return 0
}

// termProgress is how far through a term a day is, in whole percent.
func termProgress(start, end, today time.Time) int {
	total := end.Sub(start).Hours()
	if total <= 0 {
		return 0
	}
	return int(math.Round(min(max(today.Sub(start).Hours()/total, 0), 1) * 100))
}

func terms(ctx context.Context, db dbgen.DBTX, school, year int64, today time.Time) ([]Term, error) {
	rows, err := db.Query(ctx, `SELECT id, COALESCE(academic_year_id, 0), name, start_date, end_date, is_active, closed_at IS NOT NULL
		FROM scheduling_academicterm
		WHERE institution_id = $1 AND COALESCE(academic_year_id, 0) = $2 ORDER BY start_date, id`, school, year)
	if err != nil {
		return nil, fmt.Errorf("terms: %w", err)
	}
	defer rows.Close()
	out := []Term{}
	ids := []int64{}
	for rows.Next() {
		t := Term{Breaks: []Break{}}
		var start, end time.Time
		var active bool
		if err := rows.Scan(&t.ID, &t.YearID, &t.Name, &start, &end, &active, &t.Closed); err != nil {
			return nil, fmt.Errorf("term: %w", err)
		}
		t.StartDate, t.EndDate = start.Format(time.DateOnly), end.Format(time.DateOnly)
		switch {
		case active && !t.Closed:
			t.Status, t.Progress = termActive, termProgress(start, end, today)
		case t.Closed || end.Before(today):
			t.Status, t.Progress = termCompleted, 100
		case !start.After(today):
			// It began, and the school moved on to another term.
			t.Status, t.Progress = termCompleted, termProgress(start, end, today)
		default:
			t.Status = termUpcoming
		}
		out, ids = append(out, t), append(ids, t.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	breaks, err := db.Query(ctx, `SELECT id, term_id, name, start_date, end_date FROM school_term_breaks
		WHERE term_id = ANY($1) ORDER BY start_date, id`, ids)
	if err != nil {
		return nil, fmt.Errorf("breaks: %w", err)
	}
	defer breaks.Close()
	for breaks.Next() {
		var b Break
		var term int64
		var start, end time.Time
		if err := breaks.Scan(&b.ID, &term, &b.Name, &start, &end); err != nil {
			return nil, fmt.Errorf("break: %w", err)
		}
		b.StartDate, b.EndDate = start.Format(time.DateOnly), end.Format(time.DateOnly)
		if i := slices.IndexFunc(out, func(t Term) bool { return t.ID == term }); i >= 0 {
			out[i].Breaks = append(out[i].Breaks, b)
		}
	}
	return out, breaks.Err()
}

func streams(ctx context.Context, db dbgen.DBTX, school int64) ([]Stream, error) {
	rows, err := db.Query(ctx, `SELECT c.id, c.title, c.class_level_id, l.name, l.level_id, c.teacher_id, COALESCE(u.full_name, ''),
		  c.capacity, c.campus_id, COALESCE(k.name, ''), c.pathway, c.is_published,
		  (SELECT count(*) FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')
		FROM classes_class c
		JOIN curriculum_classlevel l ON l.id = c.class_level_id
		LEFT JOIN accounts_user u ON u.id = c.teacher_id
		LEFT JOIN school_campuses k ON k.id = c.campus_id
		WHERE c.institution_id = $1 AND c.is_stream
		ORDER BY l.internal_canonical_grade, c.title, c.id`, school)
	if err != nil {
		return nil, fmt.Errorf("streams: %w", err)
	}
	defer rows.Close()
	out := []Stream{}
	for rows.Next() {
		var s Stream
		if err := rows.Scan(&s.ID, &s.Name, &s.ClassLevelID, &s.ClassLevel, &s.LevelID, &s.TeacherID, &s.Teacher,
			&s.Capacity, &s.CampusID, &s.Campus, &s.Pathway, &s.IsActive, &s.Enrolled); err != nil {
			return nil, fmt.Errorf("stream: %w", err)
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func campuses(ctx context.Context, db dbgen.DBTX, school int64) ([]Campus, error) {
	rows, err := db.Query(ctx, `SELECT k.id, k.name, k.district, k.school_type, k.boarding, k.is_main, k.is_active,
		  (SELECT count(DISTINCT e.student_id) FROM classes_class c
		   JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.status = 'active'
		   WHERE c.institution_id = k.institution_id AND c.is_stream AND (c.campus_id = k.id OR (c.campus_id IS NULL AND k.is_main)))
		FROM school_campuses k WHERE k.institution_id = $1 ORDER BY k.is_main DESC, k.name`, school)
	if err != nil {
		return nil, fmt.Errorf("campuses: %w", err)
	}
	defer rows.Close()
	out := []Campus{}
	for rows.Next() {
		var c Campus
		if err := rows.Scan(&c.ID, &c.Name, &c.District, &c.SchoolType, &c.Boarding, &c.IsMain, &c.IsActive, &c.Enrolled); err != nil {
			return nil, fmt.Errorf("campus: %w", err)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// staff are the school's leaders and teachers, who can be class teachers.
func staff(ctx context.Context, db dbgen.DBTX, school int64) ([]Person, error) {
	rows, err := db.Query(ctx, `SELECT DISTINCT u.id, u.full_name, u.verified_at IS NOT NULL FROM institutions_institutionmembership m
		JOIN accounts_user u ON u.id = m.user_id
		WHERE m.institution_id = $1 AND m.status = 'active' AND m.role = ANY($2) ORDER BY u.full_name, u.id`,
		school, classTeacherRoles)
	if err != nil {
		return nil, fmt.Errorf("staff: %w", err)
	}
	defer rows.Close()
	out := []Person{}
	for rows.Next() {
		var p Person
		if err := rows.Scan(&p.ID, &p.Name, &p.Checked); err != nil {
			return nil, fmt.Errorf("staff member: %w", err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// classTeacherRoles are the school roles that can be a stream's class teacher.
var classTeacherRoles = append(append([]string{}, roles.Leaders...), roles.Teachers...)
