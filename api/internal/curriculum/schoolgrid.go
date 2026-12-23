package curriculum

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// A school's subject grid, for its Academic Structure page: every class it teaches with every subject the
// curriculum gives that class. It is the offerings page's rules (offerings_rules.go) read one subject at a time.

// GridSubject is one subject of one class.
type GridSubject struct {
	ID          int64
	Code        string
	Name        string
	Compulsory  bool // the curriculum requires it of every learner
	Alternative bool // arranged for a learner who needs it, in place of other subjects
	Offered     bool // the school teaches it in this class
}

// GridClass is a class the school teaches.
type GridClass struct {
	ClassID   int64
	ClassName string
	Grade     int32
	LevelID   int64
	LevelName string
	Authority string // the curriculum's publisher, such as NCDC
	Subjects  []GridSubject
}

type gridSchool struct {
	country, level string
}

func readGridSchool(ctx context.Context, db dbgen.DBTX, school int64) (gridSchool, error) {
	var s gridSchool
	if err := db.QueryRow(ctx, `SELECT country_code, school_level FROM institutions_institution WHERE id = $1`, school).Scan(&s.country, &s.level); err != nil {
		return s, fmt.Errorf("grid school: %w", err)
	}
	return s, nil
}

// SchoolGrid reads the classes a school teaches, each with its subjects and whether the school offers them. A
// class the school hasn't set up offers every elective, as on the offerings page.
func SchoolGrid(ctx context.Context, db dbgen.DBTX, school int64) ([]GridClass, error) {
	s, err := readGridSchool(ctx, db, school)
	if err != nil {
		return nil, err
	}
	q := dbgen.New(db)
	rows, err := q.ProgrammeRows(ctx, s.country)
	if err != nil {
		return nil, fmt.Errorf("programme rows: %w", err)
	}
	classes, err := countryClasses(ctx, q, s.country)
	if err != nil {
		return nil, err
	}
	set, err := q.SchoolOfferingClasses(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("offering classes: %w", err)
	}
	offered, err := q.SchoolOfferedSubjects(ctx, school)
	if err != nil {
		return nil, fmt.Errorf("offered subjects: %w", err)
	}
	type meta struct {
		level     int64
		grade     int32
		authority string
	}
	metas := map[int64]meta{}
	for _, r := range rows {
		metas[r.ClassID] = meta{level: r.LevelID, grade: r.Grade, authority: r.TrackName}
	}
	out := []GridClass{}
	for _, c := range classes {
		if !teachesLevel(s.level, c.LevelName) {
			continue
		}
		m := metas[c.ClassID]
		g := GridClass{ClassID: c.ClassID, ClassName: c.ClassName, Grade: m.grade, LevelID: m.level, LevelName: c.LevelName, Authority: m.authority}
		isSet := slices.ContainsFunc(set, func(o dbgen.SchoolOfferingClassesRow) bool { return o.ClassLevelID == c.ClassID })
		alts := alternativeCodes(c.Rules)
		for _, sub := range c.Subjects {
			alt := slices.Contains(alts, sub.Code)
			chosen := slices.ContainsFunc(offered, func(o dbgen.SchoolOfferedSubjectsRow) bool {
				return o.ClassLevelID == c.ClassID && o.SubjectID == sub.ID
			})
			g.Subjects = append(g.Subjects, GridSubject{ID: sub.ID, Code: sub.Code, Name: sub.Name, Compulsory: sub.Compulsory,
				Alternative: alt, Offered: sub.Compulsory || (!alt && (!isSet || chosen))})
		}
		out = append(out, g)
	}
	return out, nil
}

// OfferElective sets whether a school offers one elective in one class, under the offerings page's rules: a
// compulsory subject is always taught, an alternative is arranged per learner, and enough electives stay on offer
// for the class's learners to choose from. SetupMessage reads the reason out of a refusal.
func OfferElective(ctx context.Context, db dbgen.DBTX, user, school, class, subject int64, offer bool) error {
	s, err := readGridSchool(ctx, db, school)
	if err != nil {
		return err
	}
	q := dbgen.New(db)
	classes, err := countryClasses(ctx, q, s.country)
	if err != nil {
		return err
	}
	i := slices.IndexFunc(classes, func(c curriculumClass) bool { return c.ClassID == class && teachesLevel(s.level, c.LevelName) })
	if i < 0 {
		return errBadSetup{"Choose a class your school teaches."}
	}
	c := classes[i]
	set, err := q.SchoolOfferingClasses(ctx, school)
	if err != nil {
		return fmt.Errorf("offering classes: %w", err)
	}
	offered, err := q.SchoolOfferedSubjects(ctx, school)
	if err != nil {
		return fmt.Errorf("offered subjects: %w", err)
	}
	isSet := slices.ContainsFunc(set, func(o dbgen.SchoolOfferingClassesRow) bool { return o.ClassLevelID == class })
	var ids []int64
	for _, e := range classElectives(c.Subjects, c.Rules) {
		chosen := !isSet || slices.ContainsFunc(offered, func(o dbgen.SchoolOfferedSubjectsRow) bool {
			return o.ClassLevelID == class && o.SubjectID == e.ID
		})
		if e.ID != subject && chosen {
			ids = append(ids, e.ID)
		}
	}
	if offer {
		ids = append(ids, subject)
	}
	slices.Sort(ids)
	if err := CheckSchoolOffering(c.ClassName, c.Subjects, c.Rules, ids); err != nil {
		return err
	}
	if err := q.SaveSchoolOfferingClass(ctx, dbgen.SaveSchoolOfferingClassParams{InstitutionID: school, ClassLevelID: class, UpdatedBy: pgtype.Int8{Int64: user, Valid: user != 0}}); err != nil {
		return fmt.Errorf("save offering class: %w", err)
	}
	if err := q.ClearSchoolOfferedSubjects(ctx, dbgen.ClearSchoolOfferedSubjectsParams{InstitutionID: school, ClassLevelID: class}); err != nil {
		return fmt.Errorf("clear offered subjects: %w", err)
	}
	if err := q.AddSchoolOfferedSubjects(ctx, dbgen.AddSchoolOfferedSubjectsParams{InstitutionID: school, ClassLevelID: class, SubjectIds: ids}); err != nil {
		return fmt.Errorf("add offered subjects: %w", err)
	}
	return nil
}

// SetupMessage is the reason a set-up was refused, when err is such a refusal.
func SetupMessage(err error) (string, bool) {
	var bad errBadSetup
	if errors.As(err, &bad) {
		return bad.msg, true
	}
	return "", false
}
