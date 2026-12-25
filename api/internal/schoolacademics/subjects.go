package schoolacademics

import (
	"cmp"
	"context"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The subject matrix. The curriculum decides which subjects a class takes and which are compulsory; a school
// chooses its electives under the offerings rules (curriculum.OfferElective), may require an elective of all its
// learners, and keeps its own name, code, department and weekly periods for a subject.

const (
	maxPeriods = 40
	maxCode    = 16
)

// departments are the departments a school files a subject under.
var departments = []string{"sciences", "languages", "humanities", "technology", "applied"}

// departmentHints file a subject by words in its curriculum name, first match first, until the school files it.
var departmentHints = []struct{ dept, words string }{
	{"applied", "agriculture|nutrition|clothing|entrepreneurship|physical education|home science|business"},
	{"technology", "information and communication|ict|technology and design|technical drawing|computer|metal work|wood work"},
	{"sciences", "mathematics|biology|chemistry|physics|science"},
	{"languages", "english|kiswahili|french|german|arabic|chinese|latin|language|literature"},
	{"humanities", "geography|history|religious|social studies|general paper|economics|art|music|creative"},
}

func departmentOf(name string) string {
	lower := strings.ToLower(name)
	for _, h := range departmentHints {
		for _, w := range strings.Split(h.words, "|") {
			if strings.Contains(lower, w) {
				return h.dept
			}
		}
	}
	return ""
}

type subjectSetting struct{ name, code, dept string }

type classSubject struct{ class, subject int64 }

type classPeriods struct {
	periods  int
	required bool
}

func subjects(ctx context.Context, db dbgen.DBTX, school int64, grid []curriculum.GridClass) ([]Subject, error) {
	settings, err := subjectSettings(ctx, db, school)
	if err != nil {
		return nil, err
	}
	periods, err := subjectPeriods(ctx, db, school)
	if err != nil {
		return nil, err
	}
	standing, err := syllabusStanding(ctx, db)
	if err != nil {
		return nil, err
	}
	out := []Subject{}
	for _, c := range grid {
		for _, s := range c.Subjects {
			i := slices.IndexFunc(out, func(o Subject) bool { return o.ID == s.ID })
			if i < 0 {
				set := settings[s.ID]
				out = append(out, Subject{ID: s.ID, Name: cmp.Or(set.name, s.Name), CurriculumName: s.Name, Code: cmp.Or(set.code, s.Code),
					Department: cmp.Or(set.dept, departmentOf(s.Name)), Verification: map[string]string{}, Cells: []Cell{}})
				i = len(out) - 1
			}
			p := periods[classSubject{c.ClassID, s.ID}]
			cell := Cell{ClassLevelID: c.ClassID, ClassLevel: c.ClassName, LevelID: c.LevelID, Periods: p.periods}
			switch {
			case s.Compulsory:
				cell.Status, cell.Locked = cellCore, true
			case s.Alternative:
				cell.Status, cell.Locked = cellBy, true
			case !s.Offered:
				cell.Status = cellNone
			case p.required:
				cell.Status = cellCore
			default:
				cell.Status = cellElective
			}
			out[i].Cells = append(out[i].Cells, cell)
			out[i].Verification[strconv.FormatInt(c.LevelID, 10)] = standing[classSubject{c.LevelID, s.ID}]
		}
	}
	for i := range out {
		for level, s := range out[i].Verification {
			if s == "" {
				out[i].Verification[level] = awaiting
			}
		}
	}
	slices.SortStableFunc(out, func(a, b Subject) int {
		return cmp.Or(cmp.Compare(codeOrder(settings[a.ID].code), codeOrder(settings[b.ID].code)), cmp.Compare(coreRank(a), coreRank(b)), cmp.Compare(a.Name, b.Name))
	})
	return out, nil
}

var digits = regexp.MustCompile(`\d+`)

// codeOrder sorts subjects the school has coded by the number in the code (MTC-101 before BIO-201), ahead of the rest.
func codeOrder(code string) int {
	if code == "" {
		return 1 << 30
	}
	n, err := strconv.Atoi(digits.FindString(code))
	if err != nil {
		return 1<<30 - 1
	}
	return n
}

// coreRank puts subjects that are core somewhere ahead of those that are only electives.
func coreRank(s Subject) int {
	if slices.ContainsFunc(s.Cells, func(c Cell) bool { return c.Status == cellCore }) {
		return 0
	}
	return 1
}

func subjectSettings(ctx context.Context, db dbgen.DBTX, school int64) (map[int64]subjectSetting, error) {
	rows, err := db.Query(ctx, `SELECT subject_id, display_name, code, department FROM school_subject_settings WHERE institution_id = $1`, school)
	if err != nil {
		return nil, fmt.Errorf("subject settings: %w", err)
	}
	defer rows.Close()
	out := map[int64]subjectSetting{}
	for rows.Next() {
		var id int64
		var s subjectSetting
		if err := rows.Scan(&id, &s.name, &s.code, &s.dept); err != nil {
			return nil, fmt.Errorf("subject setting: %w", err)
		}
		out[id] = s
	}
	return out, rows.Err()
}

func subjectPeriods(ctx context.Context, db dbgen.DBTX, school int64) (map[classSubject]classPeriods, error) {
	rows, err := db.Query(ctx, `SELECT class_level_id, subject_id, periods, required FROM school_subject_periods WHERE institution_id = $1`, school)
	if err != nil {
		return nil, fmt.Errorf("subject periods: %w", err)
	}
	defer rows.Close()
	out := map[classSubject]classPeriods{}
	for rows.Next() {
		var k classSubject
		var p classPeriods
		if err := rows.Scan(&k.class, &k.subject, &p.periods, &p.required); err != nil {
			return nil, fmt.Errorf("subject period: %w", err)
		}
		out[k] = p
	}
	return out, rows.Err()
}

// syllabusStanding says, per education level and subject, where Maple's material stands: verified when Maple holds
// the publisher's syllabus and has verified it, adapted when Maple teaches the subject from its own material that
// no verified syllabus stands behind yet. Anything else is still awaited.
func syllabusStanding(ctx context.Context, db dbgen.DBTX) (map[classSubject]string, error) {
	rows, err := db.Query(ctx, `SELECT education_level_id, subject_id, 'verified' FROM curriculum_source_documents
		WHERE kind = 'syllabus' AND status = 'verified' AND subject_id IS NOT NULL AND education_level_id IS NOT NULL
		UNION
		SELECT l.level_id, t.subject_id, 'adapted' FROM curriculum_topic t JOIN curriculum_classlevel l ON l.id = t.class_level_id`)
	if err != nil {
		return nil, fmt.Errorf("syllabus standing: %w", err)
	}
	defer rows.Close()
	out := map[classSubject]string{}
	for rows.Next() {
		var k classSubject
		var s string
		if err := rows.Scan(&k.class, &k.subject, &s); err != nil {
			return nil, fmt.Errorf("syllabus standing row: %w", err)
		}
		if out[k] != verified {
			out[k] = s
		}
	}
	return out, rows.Err()
}

type subjectInput struct {
	DisplayName *string `json:"display_name"`
	Code        *string `json:"code"`
	Department  *string `json:"department"`
	Classes     []struct {
		ClassLevelID int64  `json:"class_level_id"`
		Status       string `json:"status"`
		Periods      *int   `json:"periods"`
	} `json:"classes"`
}

func (h *Handler) saveSubject(r *http.Request, tx pgx.Tx, school, user int64) (int64, error) {
	ctx := r.Context()
	subject := positive(chi.URLParam(r, "id"))
	var in subjectInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	grid, err := curriculum.SchoolGrid(ctx, tx, school)
	if err != nil {
		return 0, err
	}
	var name string
	for _, c := range grid {
		if i := slices.IndexFunc(c.Subjects, func(s curriculum.GridSubject) bool { return s.ID == subject }); i >= 0 {
			name = c.Subjects[i].Name
		}
	}
	if name == "" {
		return 0, errNotFound
	}
	if err := saveSubjectSetting(ctx, tx, school, subject, in); err != nil {
		return 0, err
	}
	for _, row := range in.Classes {
		ci := slices.IndexFunc(grid, func(c curriculum.GridClass) bool { return c.ClassID == row.ClassLevelID })
		si := -1
		if ci >= 0 {
			si = slices.IndexFunc(grid[ci].Subjects, func(s curriculum.GridSubject) bool { return s.ID == subject })
		}
		if si < 0 {
			return 0, invalid("%s is not a subject of that class in your school's curriculum.", name)
		}
		class, s := grid[ci], grid[ci].Subjects[si]
		if row.Periods != nil && (*row.Periods < 0 || *row.Periods > maxPeriods) {
			return 0, invalid("Periods a week are 0 to %d.", maxPeriods)
		}
		required := false
		switch {
		case s.Compulsory && row.Status != cellCore:
			return 0, invalid("%s is compulsory in %s, so it stays a core subject.", name, class.ClassName)
		case s.Alternative && row.Status != cellBy:
			return 0, invalid("%s is arranged for a learner who needs it in %s, not offered to a whole class.", name, class.ClassName)
		case s.Compulsory, s.Alternative:
		case row.Status == cellCore || row.Status == cellElective:
			required = row.Status == cellCore
			if !s.Offered {
				if err := curriculum.OfferElective(ctx, tx, user, school, class.ClassID, subject, true); err != nil {
					return 0, err
				}
			}
		case row.Status == cellNone:
			if s.Offered {
				if err := curriculum.OfferElective(ctx, tx, user, school, class.ClassID, subject, false); err != nil {
					return 0, err
				}
			}
		default:
			return 0, invalid("%s", "A subject is core, elective or not offered in a class.")
		}
		if _, err := tx.Exec(ctx, `INSERT INTO school_subject_periods (institution_id, class_level_id, subject_id, periods, required)
			VALUES ($1, $2, $3, COALESCE($4, 0), $5)
			ON CONFLICT (institution_id, class_level_id, subject_id)
			DO UPDATE SET periods = COALESCE($4, school_subject_periods.periods), required = EXCLUDED.required`,
			school, class.ClassID, subject, row.Periods, required); err != nil {
			return 0, fmt.Errorf("save periods: %w", err)
		}
	}
	return subject, nil
}

func saveSubjectSetting(ctx context.Context, tx pgx.Tx, school, subject int64, in subjectInput) error {
	if in.DisplayName == nil && in.Code == nil && in.Department == nil {
		return nil
	}
	clean := func(p *string, max int, what string) (*string, error) {
		if p == nil {
			return nil, nil
		}
		s := strings.Join(strings.Fields(*p), " ")
		if len(s) > max {
			return nil, invalid("Keep the %s to %d characters.", what, max)
		}
		return &s, nil
	}
	name, err := clean(in.DisplayName, 80, "subject's name")
	if err != nil {
		return err
	}
	code, err := clean(in.Code, maxCode, "code")
	if err != nil {
		return err
	}
	if in.Department != nil && *in.Department != "" && !slices.Contains(departments, *in.Department) {
		return invalid("%s", "Choose Sciences, Languages, Humanities, Technology or Applied.")
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_subject_settings (institution_id, subject_id, display_name, code, department)
		VALUES ($1, $2, COALESCE($3, ''), COALESCE($4, ''), COALESCE($5, ''))
		ON CONFLICT (institution_id, subject_id) DO UPDATE SET
		  display_name = COALESCE($3, school_subject_settings.display_name),
		  code = COALESCE($4, school_subject_settings.code),
		  department = COALESCE($5, school_subject_settings.department)`,
		school, subject, name, code, in.Department); err != nil {
		return fmt.Errorf("save subject setting: %w", err)
	}
	return nil
}
