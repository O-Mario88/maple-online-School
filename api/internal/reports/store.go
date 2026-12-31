package reports

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/cocurricular"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/reportrights"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolterm"
)

var (
	ErrNotFound        = errors.New("not found")
	ErrNoTerm          = errors.New("no term")
	ErrNotEnrolled     = errors.New("student not enrolled")
	ErrReportPublished = errors.New("report already published")
	ErrNotSupported    = errors.New("the teacher did not support the learner in the subject this term")
)

// ClassInfo is what the handler needs to decide who may act on a class.
type ClassInfo struct {
	ID, Institution, Teacher int64
	Title                    string
}

// SubjectMark matches the fields of the Django SubjectGrade model.
type SubjectMark struct {
	ID             int64  `json:"id"`
	Student        int64  `json:"student"`
	StudentName    string `json:"student_name"`
	AssignedClass  int64  `json:"assigned_class"`
	ClassTitle     string `json:"class_title"`
	SubjectName    string `json:"subject_name"`
	Term           int64  `json:"term"`
	TermName       string `json:"term_name"`
	FormativeScore string `json:"formative_score"`
	SummativeScore string `json:"summative_score"`
	// OutOf100 is a mark entered whole, so its two parts mean nothing.
	OutOf100       bool      `json:"out_of_100"`
	TotalScore     *string   `json:"total_score"`
	GradeLetter    *string   `json:"grade_letter"`
	Descriptor     *string   `json:"descriptor"`
	TeacherRemarks *string   `json:"teacher_remarks"`
	FinalizedBy    *int64    `json:"finalized_by"`
	FinalizedAt    time.Time `json:"finalized_at"`
	// Constructs is, on a report card, the learner's construct record in an Advanced Secondary subject (N5d): the
	// school's record from its Activities of Integration, never a UNEB result.
	Constructs *activities.ConstructRecord `json:"constructs,omitempty"`
}

// Report matches the Django ReportCardSerializer, plus the subjects on a detail view.
type Report struct {
	ID                  int64         `json:"id"`
	Institution         int64         `json:"institution"`
	Student             int64         `json:"student"`
	StudentName         string        `json:"student_name"`
	Term                int64         `json:"term"`
	TermName            string        `json:"term_name"`
	OverallScore        *string       `json:"overall_score"`
	OverallGradeLetter  *string       `json:"overall_grade_letter"`
	PromotionStatus     *string       `json:"promotion_status"`
	ClassTeacherRemarks *string       `json:"class_teacher_remarks"`
	HeadteacherRemarks  *string       `json:"headteacher_remarks"`
	IsPublished         bool          `json:"is_published"`
	PublishedAt         *time.Time    `json:"published_at"`
	GeneratedAt         time.Time     `json:"generated_at"`
	Subjects            []SubjectMark `json:"subjects,omitempty"`
	// CoCurricular is, on a report card, what the learner's patrons wrote for the term in the co-curricular
	// guideline's words (N8b): never a score, grade or mark.
	CoCurricular []cocurricular.TermRecord `json:"co_curricular,omitempty"`
	MayWrite     *MayWrite                 `json:"may_write,omitempty"`
}

// ClassConstructs is GET /api/v1/grading/constructs/?class=: each learner's construct record in the class's subject
// (N5d). ByConstructs is false, with no learners, where the subject is not assessed by constructs.
type ClassConstructs struct {
	Class        int64               `json:"class"`
	ClassTitle   string              `json:"class_title"`
	SubjectName  string              `json:"subject_name"`
	ByConstructs bool                `json:"by_constructs"`
	Learners     []LearnerConstructs `json:"learners"`
}

// LearnerConstructs is one learner's construct record in a class.
type LearnerConstructs struct {
	Student     int64                      `json:"student"`
	StudentName string                     `json:"student_name"`
	Record      activities.ConstructRecord `json:"record"`
}

// MarkEntry is one student's scores for a class this term.
type MarkEntry struct {
	Student              int64
	Formative, Summative float64
	Remarks              *string // nil leaves the remark that is there
}

// Author is who enters marks. A leader may write any teacher's remark; a teacher only their own subject's.
type Author struct {
	ID     int64
	Leader bool
}

// MayWrite is what the viewer may write on a draft card.
type MayWrite struct {
	ClassTeacher bool `json:"class_teacher"`
	HeadTeacher  bool `json:"head_teacher"`
}

// Filter narrows a listing.
type Filter struct {
	Class, Term, Student *int64
}

// ReportChange holds the fields a PATCH may change (nil = unchanged).
type ReportChange struct {
	ClassTeacherRemarks, HeadteacherRemarks, PromotionStatus *string
}

// PostgresStore implements Store.
type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
	work WorkReader
}

// NewPostgresStore wraps the connection pool.
func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func (s *PostgresStore) SchoolsWithRoles(ctx context.Context, userID int64, rs []string) ([]int64, error) {
	ids, err := s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: rs})
	if err != nil {
		return nil, fmt.Errorf("load schools: %w", err)
	}
	return ids, nil
}

func (s *PostgresStore) Class(ctx context.Context, id int64) (ClassInfo, error) {
	row, err := s.q.ClassBasics(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ClassInfo{}, ErrNotFound
	}
	if err != nil {
		return ClassInfo{}, fmt.Errorf("load class: %w", err)
	}
	return ClassInfo{ID: row.ID, Institution: row.InstitutionID, Teacher: row.TeacherID, Title: row.Title}, nil
}

// Term returns the requested term if it belongs to the school, or the current one.
func (s *PostgresStore) Term(ctx context.Context, school int64, requested *int64) (int64, error) {
	if requested != nil {
		ok, err := s.q.TermInSchool(ctx, dbgen.TermInSchoolParams{ID: *requested, InstitutionID: school})
		if err != nil {
			return 0, fmt.Errorf("check term: %w", err)
		}
		if !ok {
			return 0, ErrNoTerm
		}
		return *requested, nil
	}
	id, err := s.q.ActiveTerm(ctx, dbgen.ActiveTermParams{InstitutionID: school, OnDate: pgtype.Date{Time: time.Now(), Valid: true}})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrNoTerm
	}
	if err != nil {
		return 0, fmt.Errorf("find term: %w", err)
	}
	return id, nil
}

// SaveMarks records every entry or none. Marks behind a published report are locked.
// A changed mark takes the term's approvals back, which it reports.
func (s *PostgresStore) SaveMarks(ctx context.Context, c ClassInfo, term int64, entries []MarkEntry, by Author) (bool, error) {
	reopened := false
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := reportrights.LockClass(ctx, tx, c.ID); err != nil {
			return err
		}
		if err := schoolterm.Open(ctx, dbgen.New(tx), term); err != nil {
			return err
		}
		q := s.q.WithTx(tx)
		var changed []int64
		roster, err := q.ActiveRosterIDs(ctx, c.ID)
		if err != nil {
			return fmt.Errorf("load roster: %w", err)
		}
		grade, err := grader(ctx, tx, c.ID)
		if err != nil {
			return err
		}
		enrolled := make(map[int64]bool, len(roster))
		for _, id := range roster {
			enrolled[id] = true
		}
		subject, err := reportrights.OwnSubject(ctx, tx, c.ID)
		if err != nil {
			return err
		}
		if subject != 0 {
			if err := reportrights.OneMark(ctx, tx, c.ID, term, subject, learnersOf(entries)); err != nil {
				return err
			}
		}
		if err := mayRemark(ctx, tx, c, term, entries, by); err != nil {
			return err
		}
		for _, e := range entries {
			if !enrolled[e.Student] {
				return ErrNotEnrolled
			}
			published, err := q.ReportPublished(ctx, dbgen.ReportPublishedParams{StudentID: e.Student, TermID: term})
			if err != nil {
				return fmt.Errorf("check report: %w", err)
			}
			if published {
				return ErrReportPublished
			}
			result := grade(e.Formative + e.Summative)
			var same bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM grading_subjectgrade WHERE student_id = $1 AND assigned_class_id = $2
				AND term_id = $3 AND COALESCE(subject_id, 0) = $6 AND (subject_id IS NULL OR in_parts) AND formative_score = $4 AND summative_score = $5)`,
				e.Student, c.ID, term, numeric(e.Formative), numeric(e.Summative), subject).Scan(&same); err != nil {
				return fmt.Errorf("the mark as it stands: %w", err)
			}
			if !same {
				changed = append(changed, e.Student)
			}
			if subject != 0 {
				if err := q.UpsertOwnSubjectGrade(ctx, dbgen.UpsertOwnSubjectGradeParams{
					StudentID: e.Student, AssignedClassID: c.ID, TermID: term, SubjectID: pgtype.Int8{Int64: subject, Valid: true},
					FormativeScore: numeric(e.Formative), SummativeScore: numeric(e.Summative), TotalScore: numeric(result.Total),
					GradeLetter: text(&result.Grade), Descriptor: text(&result.Descriptor), TeacherRemarks: text(e.Remarks),
					FinalizedByID: pgtype.Int8{Int64: by.ID, Valid: true},
				}); err != nil {
					return fmt.Errorf("save mark: %w", err)
				}
				continue
			}
			params := dbgen.UpsertSubjectGradeParams{
				StudentID: e.Student, AssignedClassID: c.ID, TermID: term,
				FormativeScore: numeric(e.Formative), SummativeScore: numeric(e.Summative), TotalScore: numeric(result.Total),
				GradeLetter: text(&result.Grade), Descriptor: text(&result.Descriptor), TeacherRemarks: text(e.Remarks),
				FinalizedByID: pgtype.Int8{Int64: by.ID, Valid: true},
			}
			if err := q.UpsertSubjectGrade(ctx, params); err != nil {
				return fmt.Errorf("save mark: %w", err)
			}
		}
		if len(changed) == 0 {
			return nil
		}
		reopened, err = reportrights.Reopen(ctx, tx, reportrights.Change{Class: c.ID, Term: term, By: by.ID, Learners: changed})
		return err
	})
	return reopened, err
}

func learnersOf(entries []MarkEntry) []int64 {
	out := make([]int64, len(entries))
	for i, e := range entries {
		out[i] = e.Student
	}
	return out
}

// mayRemark refuses a remark on a learner the teacher did not support in the class's subject this term. A remark sent
// back as it stands is no new one.
func mayRemark(ctx context.Context, tx pgx.Tx, c ClassInfo, term int64, entries []MarkEntry, by Author) error {
	remarks := map[int64]string{}
	learners := []int64{}
	for _, e := range entries {
		if e.Remarks != nil {
			remarks[e.Student] = *e.Remarks
			learners = append(learners, e.Student)
		}
	}
	if by.Leader || len(learners) == 0 {
		return nil
	}
	class, err := dbgen.New(tx).ClassCurriculumSubject(ctx, c.ID)
	if err != nil {
		return fmt.Errorf("class subject: %w", err)
	}
	rows, err := tx.Query(ctx, `SELECT student_id, COALESCE(teacher_remarks, '') FROM grading_subjectgrade
		WHERE assigned_class_id = $1 AND term_id = $2 AND COALESCE(subject_id, 0) = $4 AND student_id = ANY($3)`, c.ID, term, learners, class.SubjectID)
	if err != nil {
		return fmt.Errorf("the remarks as they stand: %w", err)
	}
	stands, err := pgx.CollectRows(rows, pgx.RowToStructByPos[struct {
		Student int64
		Remarks string
	}])
	if err != nil {
		return fmt.Errorf("the remarks as they stand: %w", err)
	}
	for _, was := range stands {
		if remarks[was.Student] == was.Remarks {
			delete(remarks, was.Student)
		}
	}
	supported, err := reportrights.Supported(ctx, tx, reportrights.Scope{Teacher: by.ID, Class: c.ID, Subject: class.SubjectID, Term: term}, learners)
	if err != nil {
		return err
	}
	for student := range remarks {
		if !supported[student] {
			return ErrNotSupported
		}
	}
	return nil
}

// Generate creates or refreshes draft report cards for the class's students.
// It returns how many were written and how many were already published.
func (s *PostgresStore) Generate(ctx context.Context, c ClassInfo, term int64) (int, int, error) {
	written, skipped := 0, 0
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		roster, err := q.ActiveRosterIDs(ctx, c.ID)
		if err != nil {
			return fmt.Errorf("load roster: %w", err)
		}
		grade, err := grader(ctx, tx, c.ID)
		if err != nil {
			return err
		}
		for _, student := range roster {
			avg, err := q.StudentTermAverage(ctx, dbgen.StudentTermAverageParams{StudentID: student, TermID: term, InstitutionID: c.Institution})
			if err != nil {
				return fmt.Errorf("average: %w", err)
			}
			params := dbgen.UpsertDraftReportParams{InstitutionID: c.Institution, StudentID: student, TermID: term}
			if avg.Subjects > 0 {
				result := grade(avg.Average)
				params.OverallScore, params.OverallGradeLetter = numeric(result.Total), text(&result.Grade)
			}
			n, err := q.UpsertDraftReport(ctx, params)
			if err != nil {
				return fmt.Errorf("save report: %w", err)
			}
			if n == 0 {
				skipped++
			} else {
				written++
			}
		}
		return nil
	})
	return written, skipped, err
}

func (s *PostgresStore) ListMarks(ctx context.Context, by Reader, f Filter, page httpx.Page) ([]SubjectMark, int64, error) {
	return listMarks(ctx, s.q, by, f, page)
}

func listMarks(ctx context.Context, q *dbgen.Queries, by Reader, f Filter, page httpx.Page) ([]SubjectMark, int64, error) {
	count, err := q.CountSubjectMarks(ctx, dbgen.CountSubjectMarksParams{LeadSchools: by.Leads, Teacher: by.Teacher, LearnerIds: by.Learners, ClassID: opt(f.Class), TermID: opt(f.Term), StudentID: opt(f.Student)})
	if err != nil {
		return nil, 0, fmt.Errorf("count marks: %w", err)
	}
	rows, err := q.ListSubjectMarks(ctx, dbgen.ListSubjectMarksParams{
		LeadSchools: by.Leads, Teacher: by.Teacher, LearnerIds: by.Learners, ClassID: opt(f.Class), TermID: opt(f.Term), StudentID: opt(f.Student),
		PageLimit: page.Limit, PageOffset: page.Offset,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list marks: %w", err)
	}
	out := make([]SubjectMark, 0, len(rows))
	for _, r := range rows {
		out = append(out, SubjectMark{
			ID: r.ID, Student: r.StudentID, StudentName: r.StudentName, AssignedClass: r.AssignedClassID, ClassTitle: r.ClassTitle,
			SubjectName: r.SubjectName, OutOf100: r.OutOf100, Term: r.TermID, TermName: r.TermName, FormativeScore: decimal(r.FormativeScore), SummativeScore: decimal(r.SummativeScore),
			TotalScore: optDecimal(r.TotalScore), GradeLetter: optText(r.GradeLetter), Descriptor: optText(r.Descriptor),
			TeacherRemarks: optText(r.TeacherRemarks), FinalizedBy: optID(r.FinalizedByID), FinalizedAt: r.FinalizedAt.Time,
		})
	}
	return out, count, nil
}

func (s *PostgresStore) ListReports(ctx context.Context, by Reader, f Filter, page httpx.Page) ([]Report, int64, error) {
	count, err := s.q.CountReports(ctx, dbgen.CountReportsParams{LeadSchools: by.Leads, Teacher: by.Teacher, LearnerIds: by.Learners, TermID: opt(f.Term), StudentID: opt(f.Student)})
	if err != nil {
		return nil, 0, fmt.Errorf("count reports: %w", err)
	}
	rows, err := s.q.ListReports(ctx, dbgen.ListReportsParams{
		LeadSchools: by.Leads, Teacher: by.Teacher, LearnerIds: by.Learners, TermID: opt(f.Term), StudentID: opt(f.Student), PageLimit: page.Limit, PageOffset: page.Offset,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list reports: %w", err)
	}
	out := make([]Report, 0, len(rows))
	for _, r := range rows {
		out = append(out, toReport(dbgen.GetReportRow(r)))
	}
	return out, count, nil
}

// GetReport returns a report the reader may see, with the subject marks they may: a teacher who isn't the learner's class
// teacher has the card with their own subjects' marks.
func (s *PostgresStore) GetReport(ctx context.Context, by Reader, id int64) (Report, error) {
	row, err := s.q.GetReport(ctx, dbgen.GetReportParams{ID: id, LeadSchools: by.Leads, Teacher: by.Teacher, LearnerIds: by.Learners})
	if errors.Is(err, pgx.ErrNoRows) {
		return Report{}, ErrNotFound
	}
	if err != nil {
		return Report{}, fmt.Errorf("get report: %w", err)
	}
	r := toReport(row)
	var then *kept
	if r.IsPublished {
		if then, err = s.keptWith(ctx, id); err != nil {
			return Report{}, err
		}
	}
	subjects, _, err := s.ListMarks(ctx, by, Filter{Term: &r.Term, Student: &r.Student}, cardMarks)
	if err != nil {
		return Report{}, err
	}
	for i := range subjects {
		if then != nil {
			if record, ok := then.Constructs[subjects[i].AssignedClass]; ok {
				subjects[i].Constructs = &record
			}
			continue
		}
		records, _, err := classRecords(ctx, s.q, subjects[i].AssignedClass, []int64{r.Student})
		if err != nil {
			return Report{}, err
		}
		if record, ok := records[r.Student]; ok {
			subjects[i].Constructs = &record
		}
	}
	r.Subjects = subjects
	if then != nil {
		r.CoCurricular = then.CoCurricular
		return r, nil
	}
	co, err := cocurricular.LearnerTermRecords(ctx, s.q, r.Student, &r.Term)
	if err != nil {
		return Report{}, fmt.Errorf("report co-curricular record: %w", err)
	}
	r.CoCurricular = co
	if r.IsPublished {
		r.CoCurricular = writtenBy(co, r.PublishedAt)
	}
	return r, nil
}

// classRecords reads the construct records of learners in a class's subject on the curriculum version its class
// level reads (docs/curriculum-ncdc.md, N5d), and the subject's name. It is nil where the subject is not assessed by
// constructs.
func classRecords(ctx context.Context, q *dbgen.Queries, classID int64, learners []int64) (map[int64]activities.ConstructRecord, string, error) {
	c, err := q.ClassCurriculumSubject(ctx, classID)
	if err != nil {
		return nil, "", fmt.Errorf("class subject: %w", err)
	}
	if c.SubjectID == 0 {
		return nil, c.SubjectName, nil
	}
	version, err := q.ProgressVersion(ctx, c.ClassLevelID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, c.SubjectName, nil
	}
	if err != nil {
		return nil, "", fmt.Errorf("class curriculum: %w", err)
	}
	records, err := activities.ConstructRecords(ctx, q, version.ID, c.SubjectID, learners)
	if err != nil {
		return nil, "", err
	}
	return records, c.SubjectName, nil
}

// ClassConstructs is the construct record of each learner on a class's roster, for its teacher and school leaders.
func (s *PostgresStore) ClassConstructs(ctx context.Context, c ClassInfo) (ClassConstructs, error) {
	out := ClassConstructs{Class: c.ID, ClassTitle: c.Title, Learners: []LearnerConstructs{}}
	roster, err := s.q.ClassRoster(ctx, c.ID)
	if err != nil {
		return out, fmt.Errorf("class roster: %w", err)
	}
	ids := make([]int64, len(roster))
	for i, l := range roster {
		ids[i] = l.StudentID
	}
	records, subject, err := classRecords(ctx, s.q, c.ID, ids)
	if err != nil {
		return out, err
	}
	out.SubjectName, out.ByConstructs = subject, records != nil
	if records == nil {
		return out, nil
	}
	for _, l := range roster {
		out.Learners = append(out.Learners, LearnerConstructs{Student: l.StudentID, StudentName: l.StudentName, Record: records[l.StudentID]})
	}
	return out, nil
}

// IsClassTeacher is whether the person is the class teacher of the card's learner.
func (s *PostgresStore) IsClassTeacher(ctx context.Context, card, person int64) (bool, error) {
	return reportrights.IsClassTeacher(ctx, s.pool, card, person)
}

// UpdateReport changes a draft card. One that is published stays as the family has it.
func (s *PostgresStore) UpdateReport(ctx context.Context, id int64, c ReportChange) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := cardOpen(ctx, tx, id); err != nil {
			return err
		}
		n, err := s.q.WithTx(tx).UpdateReport(ctx, changeParams(id, c))
		if err != nil {
			return fmt.Errorf("update report: %w", err)
		}
		if n == 0 {
			return ErrReportPublished
		}
		return nil
	})
}

// cardOpen refuses to change the remarks on a card of a closed term.
func cardOpen(ctx context.Context, tx pgx.Tx, card int64) error {
	var term int64
	if err := tx.QueryRow(ctx, `SELECT term_id FROM grading_reportcard WHERE id = $1`, card).Scan(&term); err != nil {
		return fmt.Errorf("the card's term: %w", err)
	}
	return schoolterm.Open(ctx, dbgen.New(tx), term)
}

func changeParams(id int64, c ReportChange) dbgen.UpdateReportParams {
	return dbgen.UpdateReportParams{ID: id, ClassTeacherRemarks: text(c.ClassTeacherRemarks), HeadteacherRemarks: text(c.HeadteacherRemarks), PromotionStatus: text(c.PromotionStatus)}
}

// ErrNotSignedOff refuses to publish a card before its class's moderation and both approvals for the term.
var ErrNotSignedOff = errors.New("the class is not signed off for the term")

// signOffSteps are the Report Cards page's sign-offs, all needed before a card goes to the family.
var signOffSteps = []string{"moderation", "class_teacher", "head_teacher"}

// lockLearnersClasses holds the marks and approvals of the learner's classes in the school still while the card goes out.
func lockLearnersClasses(ctx context.Context, tx pgx.Tx, student, school int64) error {
	rows, err := tx.Query(ctx, `SELECT DISTINCT c.id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
		WHERE e.student_id = $1 AND e.status = 'active' AND c.institution_id = $2 ORDER BY c.id`, student, school)
	if err != nil {
		return fmt.Errorf("the learner's classes: %w", err)
	}
	classes, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("the learner's classes: %w", err)
	}
	return reportrights.LockClass(ctx, tx, classes...)
}

// PublishReport publishes one card once its class is signed off for the term, and tells the learner's parents.
func (s *PostgresStore) PublishReport(ctx context.Context, r Report, c ReportChange) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if err := lockLearnersClasses(ctx, tx, r.Student, r.Institution); err != nil {
			return err
		}
		if c != (ReportChange{}) {
			if err := cardOpen(ctx, tx, r.ID); err != nil {
				return err
			}
		}
		if n, err := s.q.WithTx(tx).UpdateReport(ctx, changeParams(r.ID, c)); err != nil {
			return fmt.Errorf("the remarks it is published with: %w", err)
		} else if n == 0 {
			return nil // published meanwhile: the family was told then
		}
		var signed int
		// The card's own class when it has one; otherwise the best-signed class the learner is enrolled in. One subject's
		// class signs for nobody who has a stream: the card carries their other subjects too.
		err := tx.QueryRow(ctx, `SELECT coalesce(max(n), 0) FROM (
			SELECT count(DISTINCT so.step) AS n FROM grading_reportcard c
			JOIN classes_classenrollment e ON e.student_id = c.student_id AND e.status = 'active' AND (c.class_id IS NULL OR e.enrolled_class_id = c.class_id)
			JOIN school_report_signoffs so ON so.class_id = e.enrolled_class_id AND so.term_id = c.term_id AND so.step = ANY($2) AND so.reopened_at IS NULL
			JOIN classes_class k ON k.id = e.enrolled_class_id
			WHERE c.id = $1 AND (k.is_stream OR k.institution_subject_id IS NULL OR NOT EXISTS (SELECT 1 FROM classes_classenrollment se
			  JOIN classes_class st ON st.id = se.enrolled_class_id AND st.is_stream AND st.institution_id = k.institution_id AND st.class_level_id = k.class_level_id
			  WHERE se.student_id = c.student_id AND se.status = 'active'))
			GROUP BY e.enrolled_class_id) signed`, r.ID, signOffSteps).Scan(&signed)
		if err != nil {
			return fmt.Errorf("the class's sign-offs: %w", err)
		}
		if signed < len(signOffSteps) {
			return ErrNotSignedOff
		}
		tag, err := tx.Exec(ctx, `UPDATE grading_reportcard SET is_published = true, published_at = now() WHERE id = $1 AND NOT is_published`, r.ID)
		if err != nil {
			return fmt.Errorf("publish report: %w", err)
		}
		if tag.RowsAffected() == 0 {
			return nil // published meanwhile: the family was told then
		}
		if err := Keep(ctx, tx, r.ID); err != nil {
			return err
		}
		first := strings.Fields(r.StudentName + " ")[0]
		note := inbox.Note{Kind: "report_card", Title: fmt.Sprintf("%s's %s report card", first, r.TermName),
			Body: fmt.Sprintf("%s's report card for %s is ready.", first, r.TermName), Link: fmt.Sprintf("/report/%d", r.ID)}
		return inbox.NotifyParents(ctx, dbgen.New(tx), r.Student, note)
	})
}

// ---- conversions ---------------------------------------------------------------

func toReport(r dbgen.GetReportRow) Report {
	out := Report{
		ID: r.ID, Institution: r.InstitutionID, Student: r.StudentID, StudentName: r.StudentName, Term: r.TermID, TermName: r.TermName,
		OverallScore: optDecimal(r.OverallScore), OverallGradeLetter: optText(r.OverallGradeLetter), PromotionStatus: optText(r.PromotionStatus),
		ClassTeacherRemarks: optText(r.ClassTeacherRemarks), HeadteacherRemarks: optText(r.HeadteacherRemarks),
		IsPublished: r.IsPublished, GeneratedAt: r.GeneratedAt.Time,
	}
	if r.PublishedAt.Valid {
		out.PublishedAt = &r.PublishedAt.Time
	}
	return out
}

func numeric(f float64) pgtype.Numeric {
	var n pgtype.Numeric
	_ = n.Scan(strconv.FormatFloat(f, 'f', 2, 64)) // a formatted float always scans
	return n
}

func decimal(n pgtype.Numeric) string {
	f, err := n.Float64Value()
	if err != nil || !f.Valid {
		return "0.00"
	}
	return strconv.FormatFloat(f.Float64, 'f', 2, 64)
}

func optDecimal(n pgtype.Numeric) *string {
	if !n.Valid {
		return nil
	}
	s := decimal(n)
	return &s
}

func text(s *string) pgtype.Text {
	if s == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: *s, Valid: true}
}

func optText(t pgtype.Text) *string {
	if !t.Valid {
		return nil
	}
	return &t.String
}

func optID(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

func opt(v *int64) pgtype.Int8 {
	if v == nil {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: *v, Valid: true}
}
