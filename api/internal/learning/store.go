package learning

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
	"github.com/O-Mario88/maple-online-School/api/internal/workattach"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

// Scope describes which schools a signed-in person can act in.
type Scope struct {
	UserID       int64
	ActiveSchool []int64 // any active membership
	StaffSchool  []int64 // active membership with a staff role
	// Learners are whose classes decide the work a non-staff person sees: a learner's own, a parent's
	// approved children's. Work reaches a learner only when it is set for a class they are enrolled in.
	Learners []int64
}

// IsStaff reports whether the person teaches or administers in any school.
func (s Scope) IsStaff() bool { return len(s.StaffSchool) > 0 }

// PostgresStore implements Store.
type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

// NewPostgresStore wraps the connection pool.
func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func (s *PostgresStore) Scope(ctx context.Context, userID int64) (Scope, error) {
	active, err := s.q.ActiveSchoolIDs(ctx, userID)
	if err != nil {
		return Scope{}, fmt.Errorf("load schools: %w", err)
	}
	staff, err := s.q.StaffSchoolIDs(ctx, dbgen.StaffSchoolIDsParams{UserID: userID, StaffRoles: roles.Staff})
	if err != nil {
		return Scope{}, fmt.Errorf("load staff schools: %w", err)
	}
	return Scope{UserID: userID, ActiveSchool: active, StaffSchool: staff}, nil
}

// ---- assignments --------------------------------------------------------------

// ListAssessments lists the work the viewer may see; mineOnly keeps it to the work the viewer set.
func (s *PostgresStore) ListAssessments(ctx context.Context, sc Scope, publishedOnly, withAnswers, mineOnly bool, page Paging) ([]Assessment, int64, error) {
	count, err := s.q.CountVisibleAssessments(ctx, dbgen.CountVisibleAssessmentsParams{
		AsLearner: !sc.IsStaff(), ViewerID: sc.UserID, LeaderRoles: roles.Leaders, LearnerIds: sc.Learners, PublishedOnly: publishedOnly, MineOnly: mineOnly,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("count assignments: %w", err)
	}
	rows, err := s.q.ListVisibleAssessments(ctx, dbgen.ListVisibleAssessmentsParams{
		AsLearner: !sc.IsStaff(), ViewerID: sc.UserID, LeaderRoles: roles.Leaders, LearnerIds: sc.Learners, PublishedOnly: publishedOnly, MineOnly: mineOnly,
		PageLimit: page.Limit, PageOffset: page.Offset,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("list assignments: %w", err)
	}
	out := make([]Assessment, 0, len(rows))
	for _, r := range rows {
		out = append(out, toAssessment(r))
	}
	if err := s.attachParts(ctx, out, sc.Learners, withAnswers); err != nil {
		return nil, 0, err
	}
	return out, count, nil
}

func (s *PostgresStore) GetAssessment(ctx context.Context, sc Scope, id int64, publishedOnly, withAnswers bool) (Assessment, error) {
	row, err := s.q.GetVisibleAssessment(ctx, dbgen.GetVisibleAssessmentParams{
		ID: id, AsLearner: !sc.IsStaff(), ViewerID: sc.UserID, LeaderRoles: roles.Leaders,
		LearnerIds: sc.Learners, PublishedOnly: publishedOnly,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Assessment{}, ErrNotFound
	}
	if err != nil {
		return Assessment{}, fmt.Errorf("get assignment: %w", err)
	}
	out := []Assessment{toAssessment(dbgen.ListVisibleAssessmentsRow(row))}
	if err := s.attachParts(ctx, out, sc.Learners, withAnswers); err != nil {
		return Assessment{}, err
	}
	return out[0], nil
}

// mayUse refuses classes the author doesn't teach and library items they can't give to learners.
func mayUse(ctx context.Context, tx pgx.Tx, q *dbgen.Queries, in NewAssessment) error {
	if len(in.Spaces) > 0 {
		own, err := q.CountOwnClassSpaces(ctx, dbgen.CountOwnClassSpacesParams{TeacherID: in.CreatedBy, SpaceIds: in.Spaces})
		if err != nil {
			return fmt.Errorf("check class spaces: %w", err)
		}
		if own != int64(len(in.Spaces)) {
			return ErrNotYourClass
		}
	}
	if len(in.SchoolClasses) > 0 {
		own, err := q.CountOwnSchoolClasses(ctx, dbgen.CountOwnSchoolClassesParams{TeacherID: in.CreatedBy, ClassIds: in.SchoolClasses})
		if err != nil {
			return fmt.Errorf("check school classes: %w", err)
		}
		if own != int64(len(in.SchoolClasses)) {
			return ErrNotYourClass
		}
	}
	return workattach.Check(ctx, tx, in.CreatedBy, in.Attached)
}

// setClasses keeps the classes and class spaces the work is set for.
func setClasses(ctx context.Context, q *dbgen.Queries, id int64, in NewAssessment) error {
	if len(in.Spaces) > 0 {
		if err := q.SetAssessmentSpaces(ctx, dbgen.SetAssessmentSpacesParams{AssessmentID: id, SpaceIds: in.Spaces}); err != nil {
			return fmt.Errorf("set the assignment's classes: %w", err)
		}
	}
	if len(in.SchoolClasses) > 0 {
		if err := q.SetAssessmentSchoolClasses(ctx, dbgen.SetAssessmentSchoolClassesParams{AssessmentID: id, ClassIds: in.SchoolClasses}); err != nil {
			return fmt.Errorf("set the assignment's school classes: %w", err)
		}
	}
	return nil
}

func (s *PostgresStore) CreateAssessment(ctx context.Context, in NewAssessment) (Assessment, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Assessment{}, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	if err := mayUse(ctx, tx, q, in); err != nil {
		return Assessment{}, err
	}
	if in, err = forPaper(ctx, tx, in); err != nil {
		return Assessment{}, err
	}
	maxScore, err := toNumeric(in.MaxScore)
	if err != nil {
		return Assessment{}, err
	}
	row, err := q.CreateAssessment(ctx, dbgen.CreateAssessmentParams{
		Title: in.Title, Instructions: in.Instructions, Type: in.Type, Source: "manual_school_test",
		MaxScore: maxScore, IsPublished: in.IsPublished, CreatedByID: pgtype.Int8{Int64: in.CreatedBy, Valid: true},
		DueAt: dueTime(in.DueAt), BuilderConfig: in.config(),
	})
	if err != nil {
		return Assessment{}, fmt.Errorf("create assignment: %w", err)
	}
	if err := setClasses(ctx, q, row.ID, in); err != nil {
		return Assessment{}, err
	}
	if err := setpapers.Keep(ctx, tx, row.ID, in.Paper); err != nil {
		return Assessment{}, err
	}
	if row.TopicID, row.TermID, err = align(ctx, q, row.ID, in.Alignment); err != nil {
		return Assessment{}, err
	}
	if err := keepChoices(ctx, tx, row.ID, in); err != nil {
		return Assessment{}, err
	}
	a := toAssessment(dbgen.ListVisibleAssessmentsRow(row))
	a.Questions, a.ModelAnswer, a.TimeLimitMinutes, a.OriginalityCheck, a.PeerReview = []Question{}, in.ModelAnswer, in.TimeLimit, in.OriginalityCheck, in.PeerReview
	if in.IsPublished {
		reached, err := q.CountAssessmentLearners(ctx, row.ID)
		if err != nil {
			return Assessment{}, fmt.Errorf("count the learners reached: %w", err)
		}
		if reached == 0 {
			return Assessment{}, ErrNobodyReached
		}
		a.LearnersReached = &reached
		if err := worknotes.Set(ctx, q, row.ID); err != nil {
			return Assessment{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return Assessment{}, fmt.Errorf("commit: %w", err)
	}
	if in.Paper != nil {
		list := []Assessment{a}
		if err := s.attachParts(ctx, list, nil, true); err != nil {
			return Assessment{}, err
		}
		return list[0], nil
	}
	return a, nil
}

// forPaper takes from the past paper what the work is marked out of and how it counts, once it can be set as asked.
func forPaper(ctx context.Context, tx pgx.Tx, in NewAssessment) (NewAssessment, error) {
	if in.Paper == nil {
		return in, nil
	}
	paper, err := setpapers.Check(ctx, tx, in.Paper.ID, in.Spaces, in.SchoolClasses)
	if err != nil {
		return in, err
	}
	if in.IsPublished {
		if err := setpapers.Times(in.Paper.OpensAt, in.DueAt, in.Paper.Timed, paper.Minutes); err != nil {
			return in, err
		}
	}
	in.MaxScore, in.Type = float64(paper.Marks), "assignment"
	says := "Answer every question before the paper closes."
	if in.Paper.Timed {
		in.Type = "test"
		says = fmt.Sprintf("Once you start, you have %d minutes. Answer every question.", paper.Minutes)
	}
	if in.Instructions == "" {
		in.Instructions = says
	}
	return in, nil
}

// shutUntilStarted is what timed work says for itself before its learner starts it.
const shutUntilStarted = "This assignment is timed. It opens when the learner presses Start."

// attachParts adds each piece of work's questions, its past paper where it is one, and what its teacher chose for it.
// learners are who it is read for; staff read the answers too.
func (s *PostgresStore) attachParts(ctx context.Context, list []Assessment, learners []int64, withAnswers bool) error {
	if err := s.attachQuestions(ctx, list, withAnswers); err != nil || len(list) == 0 {
		return err
	}
	ids := make([]int64, len(list))
	for i := range list {
		ids[i] = list[i].ID
	}
	papers, err := setpapers.Of(ctx, s.pool, ids)
	if err != nil {
		return err
	}
	for i := range list {
		list[i].Paper = papers[list[i].ID]
	}
	return s.attachChoices(ctx, list, ids, learners, withAnswers)
}

// keepChoices keeps what stands apart from the builder config, which learners are sent with the work.
func keepChoices(ctx context.Context, tx pgx.Tx, id int64, in NewAssessment) error {
	if _, err := tx.Exec(ctx, `UPDATE assessments_assessment SET model_answer = $2, time_limit_minutes = $3, originality_check = $4, peer_review = $5 WHERE id = $1`, id, in.ModelAnswer, in.TimeLimit, in.OriginalityCheck, in.PeerReview); err != nil {
		return fmt.Errorf("keep the choices for the work: %w", err)
	}
	return nil
}

// attachChoices adds each piece of work's time limit, and for staff its model answer and whether wording is compared. Timed work none of the learners
// has opened yet loses everything that says what the task is.
func (s *PostgresStore) attachChoices(ctx context.Context, list []Assessment, ids, learners []int64, withAnswers bool) error {
	rows, err := s.pool.Query(ctx, `SELECT id, time_limit_minutes, CASE WHEN $2 THEN model_answer ELSE '' END, $2 AND originality_check, peer_review, NOT $2 AND work_unopened(id, $3)
		FROM assessments_assessment WHERE id = ANY($1)`, ids, withAnswers, some(learners))
	if err != nil {
		return fmt.Errorf("the choices for the work: %w", err)
	}
	type choices struct {
		limit  *int
		answer string
		check  bool
		review bool
		shut   bool
	}
	of := make(map[int64]choices, len(list))
	var id int64
	var c choices
	if _, err := pgx.ForEachRow(rows, []any{&id, &c.limit, &c.answer, &c.check, &c.review, &c.shut}, func() error { of[id] = c; return nil }); err != nil {
		return fmt.Errorf("read the choices for the work: %w", err)
	}
	for i := range list {
		c := of[list[i].ID]
		list[i].TimeLimitMinutes, list[i].ModelAnswer, list[i].OriginalityCheck, list[i].PeerReview = c.limit, c.answer, c.check, c.review
		if c.shut {
			list[i].Instructions, list[i].BuilderConfig, list[i].Questions = shutUntilStarted, nil, []Question{}
		}
	}
	return nil
}

func (s *PostgresStore) attachQuestions(ctx context.Context, list []Assessment, withAnswers bool) error {
	if len(list) == 0 {
		return nil
	}
	idx := make(map[int64]int, len(list))
	ids := make([]int64, 0, len(list))
	for i := range list {
		list[i].Questions = []Question{}
		idx[list[i].ID] = i
		ids = append(ids, list[i].ID)
	}
	rows, err := s.q.ListQuestions(ctx, ids)
	if err != nil {
		return fmt.Errorf("list questions: %w", err)
	}
	for _, r := range rows {
		q := Question{ID: r.ID, Type: r.Type, Content: r.Content, Marks: decimalString(r.Marks), Order: r.Order, Options: json.RawMessage(r.Options)}
		if withAnswers {
			answer := r.CorrectAnswer
			q.CorrectAnswer = &answer
		}
		i := idx[r.AssessmentID]
		list[i].Questions = append(list[i].Questions, q)
	}
	return nil
}

// ---- submissions --------------------------------------------------------------

func (s *PostgresStore) ListStudentSubmissions(ctx context.Context, studentID int64, page Paging) ([]Submission, int64, error) {
	count, err := s.q.CountStudentSubmissions(ctx, studentID)
	if err != nil {
		return nil, 0, fmt.Errorf("count submissions: %w", err)
	}
	rows, err := s.q.ListStudentSubmissions(ctx, dbgen.ListStudentSubmissionsParams{StudentID: studentID, PageLimit: page.Limit, PageOffset: page.Offset})
	if err != nil {
		return nil, 0, fmt.Errorf("list submissions: %w", err)
	}
	out := make([]Submission, 0, len(rows))
	for _, r := range rows {
		out = append(out, withSubmissionContext(r))
	}
	return out, count, nil
}

func (s *PostgresStore) ListStaffSubmissions(ctx context.Context, sc Scope, page Paging) ([]Submission, int64, error) {
	count, err := s.q.CountStaffSubmissions(ctx, dbgen.CountStaffSubmissionsParams{SchoolIds: sc.StaffSchool, ViewerID: sc.UserID, LeaderRoles: roles.Leaders})
	if err != nil {
		return nil, 0, fmt.Errorf("count submissions: %w", err)
	}
	rows, err := s.q.ListStaffSubmissions(ctx, dbgen.ListStaffSubmissionsParams{SchoolIds: sc.StaffSchool, ViewerID: sc.UserID, LeaderRoles: roles.Leaders, PageLimit: page.Limit, PageOffset: page.Offset})
	if err != nil {
		return nil, 0, fmt.Errorf("list submissions: %w", err)
	}
	out := make([]Submission, 0, len(rows))
	for _, r := range rows {
		out = append(out, withSubmissionContext(dbgen.ListStudentSubmissionsRow(r)))
	}
	return out, count, nil
}

// Submit records a student's answers once. Multiple-choice questions are
// marked straight away; anything else waits for the teacher.
func (s *PostgresStore) Submit(ctx context.Context, a Assessment, studentID int64, answers map[string]json.RawMessage) (Submission, error) {
	var out Submission
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		key := "submission:" + strconv.FormatInt(a.ID, 10) + ":" + strconv.FormatInt(studentID, 10)
		if err := q.LockStudentAssessment(ctx, key); err != nil {
			return fmt.Errorf("lock submission: %w", err)
		}
		exists, err := q.SubmissionExists(ctx, dbgen.SubmissionExistsParams{AssessmentID: a.ID, StudentID: studentID})
		if err != nil {
			return fmt.Errorf("check submission: %w", err)
		}
		if exists {
			return ErrAlreadySubmitted
		}
		if paper, err := setpapers.IsPaper(ctx, tx, a.ID); err != nil {
			return err
		} else if paper {
			return setpapers.ErrPaper
		}
		status, total, err := autoMark(ctx, q, a.ID, answers)
		if err != nil {
			return err
		}
		body, err := json.Marshal(answers)
		if err != nil {
			return fmt.Errorf("encode answers: %w", err)
		}
		row, err := q.CreateSubmission(ctx, dbgen.CreateSubmissionParams{
			AssessmentID: a.ID, StudentID: studentID, Status: status, AnswersData: body, TotalScore: total,
		})
		if err != nil {
			return fmt.Errorf("create submission: %w", err)
		}
		out = toSubmission(row)
		if status == "graded" {
			return worknotes.MarkedAtOnce(ctx, q, row.ID, fromNumeric(total))
		}
		// Work that waits for the teacher tells them it is in (audit D-25).
		return worknotes.HandedIn(ctx, tx, a.ID, studentID)
	})
	return out, err
}

// autoMark scores multiple-choice questions. A submission is only marked
// "graded" when every question is multiple choice and there is at least one.
func autoMark(ctx context.Context, q *dbgen.Queries, assessmentID int64, answers map[string]json.RawMessage) (string, pgtype.Numeric, error) {
	questions, err := q.ListQuestions(ctx, []int64{assessmentID})
	if err != nil {
		return "", pgtype.Numeric{}, fmt.Errorf("list questions: %w", err)
	}
	if len(questions) == 0 {
		return "submitted", pgtype.Numeric{}, nil
	}
	total, objective := 0.0, true
	for _, qu := range questions {
		if qu.Type != "mcq" {
			objective = false
			continue
		}
		var given string
		if raw, ok := answers[strconv.FormatInt(qu.ID, 10)]; ok && json.Unmarshal(raw, &given) == nil && given == qu.CorrectAnswer {
			total += fromNumeric(qu.Marks)
		}
	}
	score, err := toNumeric(total)
	if err != nil {
		return "", pgtype.Numeric{}, err
	}
	if objective {
		return "graded", score, nil
	}
	return "submitted", score, nil
}

// ---- grades -------------------------------------------------------------------

func (s *PostgresStore) ListStudentGrades(ctx context.Context, students []int64, page Paging) ([]Grade, int64, error) {
	count, err := s.q.CountStudentGrades(ctx, students)
	if err != nil {
		return nil, 0, fmt.Errorf("count grades: %w", err)
	}
	rows, err := s.q.ListStudentGrades(ctx, dbgen.ListStudentGradesParams{StudentIds: students, PageLimit: page.Limit, PageOffset: page.Offset})
	if err != nil {
		return nil, 0, fmt.Errorf("list grades: %w", err)
	}
	out := make([]Grade, 0, len(rows))
	for _, r := range rows {
		out = append(out, withGradeContext(dbgen.ListStaffGradesRow(r)))
	}
	return out, count, nil
}

func (s *PostgresStore) ListStaffGrades(ctx context.Context, sc Scope, page Paging) ([]Grade, int64, error) {
	count, err := s.q.CountStaffGrades(ctx, dbgen.CountStaffGradesParams{SchoolIds: sc.StaffSchool, ViewerID: sc.UserID, LeaderRoles: roles.Leaders})
	if err != nil {
		return nil, 0, fmt.Errorf("count grades: %w", err)
	}
	rows, err := s.q.ListStaffGrades(ctx, dbgen.ListStaffGradesParams{SchoolIds: sc.StaffSchool, ViewerID: sc.UserID, LeaderRoles: roles.Leaders, PageLimit: page.Limit, PageOffset: page.Offset})
	if err != nil {
		return nil, 0, fmt.Errorf("list grades: %w", err)
	}
	out := make([]Grade, 0, len(rows))
	for _, r := range rows {
		out = append(out, withGradeContext(r))
	}
	return out, count, nil
}

// Grade records or updates the grade for a submission the staff member can
// reach, and marks the submission graded. It reports whether it was new.
func (s *PostgresStore) Grade(ctx context.Context, sc Scope, submissionID int64, score float64, feedback *string, reason string) (Grade, bool, error) {
	var (
		out     Grade
		created bool
	)
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		sub, err := q.GetSubmissionForGrading(ctx, dbgen.GetSubmissionForGradingParams{SubmissionID: submissionID, SchoolIds: sc.StaffSchool, ViewerID: sc.UserID, LeaderRoles: roles.Leaders})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("load submission: %w", err)
		}
		if err := notPaper(ctx, tx, submissionID); err != nil {
			return err
		}
		if score > fromNumeric(sub.MaxScore) {
			return ErrScoreTooHigh
		}
		value, err := toNumeric(score)
		if err != nil {
			return err
		}
		text := pgtype.Text{}
		if feedback != nil {
			text = pgtype.Text{String: *feedback, Valid: true}
		}
		if err := q.LockSubmission(ctx, submissionID); err != nil {
			return fmt.Errorf("hold the submission: %w", err)
		}
		if err := notReturned(ctx, tx, submissionID); err != nil {
			return err
		}
		before, err := worknotes.MarkBefore(ctx, q, submissionID)
		if err != nil {
			return err
		}
		if before != nil && *before != score && reason == "" {
			return ErrNeedReason
		}
		row, err := q.UpsertGrade(ctx, dbgen.UpsertGradeParams{SubmissionID: submissionID, Score: value, TeacherFeedback: text, ChangeReason: reason, MarkedByID: pgtype.Int8{Int64: sc.UserID, Valid: true}})
		if err != nil {
			return fmt.Errorf("save grade: %w", err)
		}
		if before != nil && *before != score {
			// Its levels on learning outcomes belonged to the rubric of the mark this one replaces.
			if _, err := q.SupersedeEvidence(ctx, dbgen.SupersedeEvidenceParams{SourceKind: worknotes.AssignmentEvidence, SourceID: submissionID}); err != nil {
				return fmt.Errorf("replace the evidence: %w", err)
			}
			if err := studyrecs.SettleWork(ctx, tx, worknotes.AssignmentEvidence, submissionID); err != nil {
				return err
			}
		}
		if err := q.MarkSubmissionGraded(ctx, submissionID); err != nil {
			return fmt.Errorf("mark graded: %w", err)
		}
		out = Grade{ID: row.ID, Submission: row.SubmissionID, Score: decimalString(row.Score), TeacherFeedback: optionalText(row.TeacherFeedback), GradedAt: row.GradedAt.Time}
		created = row.Created
		return worknotes.Marked(ctx, q, submissionID, before, score, reason)
	})
	return out, created, err
}

// ---- row conversion -----------------------------------------------------------

func toAssessment(r dbgen.ListVisibleAssessmentsRow) Assessment {
	var cfg json.RawMessage
	if len(r.BuilderConfig) > 0 && string(r.BuilderConfig) != "{}" {
		cfg = json.RawMessage(r.BuilderConfig)
	}
	return Assessment{
		ID: r.ID, Title: r.Title, Instructions: r.Instructions, Type: r.Type, Source: r.Source,
		MaxScore: decimalString(r.MaxScore), IsPublished: r.IsPublished, CreatedAt: r.CreatedAt.Time,
		CreatedBy: optionalID(r.CreatedByID), TargetGroup: optionalID(r.TargetGroupID),
		Term: optionalID(r.TermID), Topic: optionalID(r.TopicID), Window: optionalID(r.WindowID),
		DueAt: optionalTime(r.DueAt), BuilderConfig: cfg, WithdrawnAt: optionalTime(r.WithdrawnAt),
	}
}

func dueTime(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}
}

func toSubmission(r dbgen.CreateSubmissionRow) Submission {
	return Submission{
		ID: r.ID, Assessment: r.AssessmentID, Student: r.StudentID, Status: r.Status,
		SubmittedAt: optionalTime(r.SubmittedAt), AnswersData: json.RawMessage(r.AnswersData),
		TotalScore: optionalDecimal(r.TotalScore),
	}
}

func withSubmissionContext(r dbgen.ListStudentSubmissionsRow) Submission {
	sub := toSubmission(dbgen.CreateSubmissionRow{
		ID: r.ID, AssessmentID: r.AssessmentID, StudentID: r.StudentID, Status: r.Status,
		SubmittedAt: r.SubmittedAt, AnswersData: r.AnswersData, TotalScore: r.TotalScore,
	})
	sub.AssessmentTitle, sub.StudentName = r.AssessmentTitle, r.StudentName
	return sub
}

func withGradeContext(r dbgen.ListStaffGradesRow) Grade {
	return Grade{
		ID: r.ID, Submission: r.SubmissionID, Score: decimalString(r.Score),
		TeacherFeedback: optionalText(r.TeacherFeedback), GradedAt: r.GradedAt.Time,
		Assessment: r.AssessmentID, AssessmentTitle: r.AssessmentTitle, MaxScore: decimalString(r.MaxScore),
		Student: r.StudentID, StudentName: r.StudentName,
	}
}

// Attachable is what the teacher can attach to work at a class level and subject.
func (s *PostgresStore) Attachable(ctx context.Context, teacher int64, at workattach.Place) ([]workattach.Choice, error) {
	return workattach.Choices(ctx, s.pool, teacher, at)
}
