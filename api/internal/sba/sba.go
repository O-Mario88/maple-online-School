// Package sba keeps a Kenyan school's school-based assessment (docs/kenya-assessment-chain.md, A3). Each task counts
// towards the national assessment the class leads to (KPSEA, KJSEA or KCBE), never KCSE, which is the legacy 8-4-4
// examination. Once the subject's KICD strands are in Maple, each task names the strand it assessed. Junior School
// tasks take KJSEA's eight bands from the score (KJSEA Regulations 13.1); other tasks take the teacher's four-level
// CBC rubric judgement, since KNEC has published no other band table.
package sba

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/knec"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	legacyExam      = "KCSE"
	bandedExam      = "KJSEA"
	maxEvidenceURL  = 2048
	firstYear       = 2020
	lastYear        = 2100
	termsInYear     = 3
	maxPercent      = 100
	centsPerPercent = 100
)

var assessmentTypes = map[string]bool{"PROJECT": true, "PRACTICAL": true, "WRITTEN": true, "PERFORMANCE_TASK": true}

// rubricLevels is the four-level CBC rubric: Exceeding, Meeting, Approaching and Below Expectation.
var rubricLevels = map[string]bool{"EE": true, "ME": true, "AE": true, "BE": true}

// Input is one SBA task's result for a learner. TargetExamCode is optional; when sent it must be the class's own exam.
type Input struct {
	LearnerID      int64   `json:"learner_id"`
	ClassLevelID   int64   `json:"class_level_id"`
	SubjectID      int64   `json:"subject_id"`
	TopicID        int64   `json:"topic_id"`
	SubtopicID     int64   `json:"subtopic_id"`
	TargetExamCode string  `json:"target_exam_code"`
	AcademicYear   int32   `json:"academic_year"`
	Term           int16   `json:"term"`
	AssessmentType string  `json:"assessment_type"`
	ScorePercent   float64 `json:"score_percent"`
	RubricBandCode string  `json:"rubric_band_code"`
	EvidenceURL    string  `json:"evidence_url"`
}

// Record is a saved SBA task result.
type Record struct {
	ID             int64      `json:"id"`
	LearnerID      int64      `json:"learner_id"`
	LearnerName    string     `json:"learner_name"`
	ClassLevelID   int64      `json:"class_level_id"`
	ClassName      string     `json:"class_name"`
	SubjectID      int64      `json:"subject_id"`
	SubjectCode    string     `json:"subject_code"`
	SubjectName    string     `json:"subject_name"`
	ExamCode       string     `json:"exam_code"`
	TopicID        int64      `json:"topic_id"`
	Strand         string     `json:"strand"`
	SubtopicID     int64      `json:"subtopic_id"`
	SubStrand      string     `json:"sub_strand"`
	AcademicYear   int32      `json:"academic_year"`
	Term           int16      `json:"term"`
	AssessmentType string     `json:"assessment_type"`
	ScorePercent   float64    `json:"score_percent"`
	RubricBandCode string     `json:"rubric_band_code"`
	EvidenceURL    string     `json:"evidence_url"`
	KNECUploadedAt *time.Time `json:"knec_uploaded_at"`
	RecordedBy     string     `json:"recorded_by"`
	CreatedAt      time.Time  `json:"created_at"`
}

var (
	errForbidden = errors.New("may not assess at the school")
	errNoLearner = errors.New("not the school's learner")
	errNoSchool  = errors.New("no such school")
)

type badInput struct{ msg string }

func (b badInput) Error() string { return b.msg }

type Handler struct {
	pool        *pgxpool.Pool
	requireUser func(http.Handler) http.Handler
}

func NewHandler(pool *pgxpool.Pool, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get("/api/v1/schools/{school}/sba-records/", h.list)
		r.Post("/api/v1/schools/{school}/sba-records/", h.record)
		r.Get("/api/v1/schools/{school}/assessments/knec-export", h.export)
	})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil {
		writeError(w, errNoSchool)
		return
	}
	q := dbgen.New(h.pool)
	if err := mayAssess(r.Context(), q, identity.UserFrom(r.Context()).ID, school); err != nil {
		writeError(w, err)
		return
	}
	filter, err := listFilter(r, school)
	if err != nil {
		writeError(w, err)
		return
	}
	records, err := load(r.Context(), q, filter)
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"records": records})
}

// listFilter reads ?learner=, ?class= and ?year=, each optional.
func listFilter(r *http.Request, school int64) (dbgen.SBARecordsParams, error) {
	filter := dbgen.SBARecordsParams{InstitutionID: school}
	var err error
	for name, dst := range map[string]*int64{"learner": &filter.LearnerID, "class": &filter.ClassLevelID} {
		if v := r.URL.Query().Get(name); v != "" {
			if *dst, err = strconv.ParseInt(v, 10, 64); err != nil {
				return filter, badInput{"Send learner and class as numbers."}
			}
		}
	}
	if v := r.URL.Query().Get("year"); v != "" {
		y, err := strconv.ParseInt(v, 10, 32)
		if err != nil {
			return filter, badInput{"Send year as a number, such as 2026."}
		}
		filter.AcademicYear = int32(y)
	}
	return filter, nil
}

func (h *Handler) record(w http.ResponseWriter, r *http.Request) {
	school, err := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	if err != nil {
		writeError(w, errNoSchool)
		return
	}
	var in Input
	if err := httpx.DecodeJSON(r, &in); err != nil {
		writeError(w, badInput{"Send learner_id, class_level_id, subject_id, academic_year, term, assessment_type and score_percent."})
		return
	}
	user := identity.UserFrom(r.Context()).ID
	var saved Record
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		saved, err = save(r.Context(), dbgen.New(tx), user, school, in)
		return err
	})
	if err != nil {
		writeError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, saved)
}

// save checks the user assesses at the school and the learner is one of its learners, then records in.
func save(ctx context.Context, q *dbgen.Queries, user, school int64, in Input) (Record, error) {
	if err := mayAssess(ctx, q, user, school); err != nil {
		return Record{}, err
	}
	ok, err := q.IsSchoolLearner(ctx, dbgen.IsSchoolLearnerParams{InstitutionID: school, UserID: in.LearnerID})
	if err != nil {
		return Record{}, fmt.Errorf("school learner: %w", err)
	}
	if !ok {
		return Record{}, errNoLearner
	}
	row, err := checked(ctx, q, in)
	if err != nil {
		return Record{}, err
	}
	row.InstitutionID, row.RecordedBy = school, pgtype.Int8{Int64: user, Valid: true}
	id, err := q.InsertSBARecord(ctx, row)
	if err != nil {
		return Record{}, fmt.Errorf("record SBA: %w", err)
	}
	records, err := load(ctx, q, dbgen.SBARecordsParams{InstitutionID: school, RecordID: id})
	if err != nil {
		return Record{}, err
	}
	if len(records) != 1 {
		return Record{}, fmt.Errorf("saved SBA %d not found", id)
	}
	return records[0], nil
}

func mayAssess(ctx context.Context, q *dbgen.Queries, user, school int64) error {
	s, err := q.OfferingSchool(ctx, dbgen.OfferingSchoolParams{UserID: user, LeaderRoles: roles.Assessors, School: school})
	if errors.Is(err, pgx.ErrNoRows) {
		return errNoSchool
	}
	if err != nil {
		return fmt.Errorf("school: %w", err)
	}
	if !s.Leads {
		return errForbidden
	}
	return nil
}

// checked validates in against the class's national exam, subject and strands, and returns the row to insert.
func checked(ctx context.Context, q *dbgen.Queries, in Input) (dbgen.InsertSBARecordParams, error) {
	if err := checkTask(in); err != nil {
		return dbgen.InsertSBARecordParams{}, err
	}
	exam, err := classExam(ctx, q, in)
	if err != nil {
		return dbgen.InsertSBARecordParams{}, err
	}
	band, err := bandFor(exam, in)
	if err != nil {
		return dbgen.InsertSBARecordParams{}, err
	}
	if err := checkStrand(ctx, q, in); err != nil {
		return dbgen.InsertSBARecordParams{}, err
	}
	return dbgen.InsertSBARecordParams{
		AccountID: in.LearnerID, ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID, ExamCode: exam,
		TopicID:      pgtype.Int8{Int64: in.TopicID, Valid: in.TopicID != 0},
		SubtopicID:   pgtype.Int8{Int64: in.SubtopicID, Valid: in.SubtopicID != 0},
		AcademicYear: in.AcademicYear, Term: in.Term, AssessmentType: in.AssessmentType,
		ScorePercent: in.ScorePercent, RubricBandCode: band,
		EvidenceUrl: pgtype.Text{String: in.EvidenceURL, Valid: in.EvidenceURL != ""},
	}, nil
}

func checkTask(in Input) error {
	switch {
	case in.TargetExamCode == legacyExam:
		return badInput{"KCSE is the legacy 8-4-4 examination and takes no CBE school-based assessment."}
	case in.AcademicYear < firstYear || in.AcademicYear > lastYear:
		return badInput{"Send the academic year, such as 2026."}
	case in.Term < 1 || in.Term > termsInYear:
		return badInput{"Kenyan schools have three terms: send term 1, 2 or 3."}
	case !assessmentTypes[in.AssessmentType]:
		return badInput{"An SBA task is a PROJECT, PRACTICAL, WRITTEN or PERFORMANCE_TASK."}
	case in.ScorePercent < 0 || in.ScorePercent > maxPercent || math.IsNaN(in.ScorePercent):
		return badInput{"A score is from 0 to 100."}
	case in.SubtopicID != 0 && in.TopicID == 0:
		return badInput{"Name the strand the sub-strand is in."}
	}
	if in.EvidenceURL != "" {
		u, err := url.Parse(in.EvidenceURL)
		if err != nil || u.Scheme != "https" || u.Host == "" || len(in.EvidenceURL) > maxEvidenceURL {
			return badInput{"Evidence is a secure https:// link to the learner's work."}
		}
	}
	return nil
}

// classExam is the national assessment the class leads to, which a sent target must match.
func classExam(ctx context.Context, q *dbgen.Queries, in Input) (string, error) {
	exam, err := q.ClassNationalExam(ctx, in.ClassLevelID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", badInput{"This class leads to no Kenyan national assessment."}
	}
	if err != nil {
		return "", fmt.Errorf("class exam: %w", err)
	}
	if in.TargetExamCode != "" && in.TargetExamCode != exam {
		return "", badInput{fmt.Sprintf("This class's school-based assessment counts towards %s.", exam)}
	}
	offers, err := q.ClassOffersSubject(ctx, dbgen.ClassOffersSubjectParams{ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
	if err != nil {
		return "", fmt.Errorf("class subject: %w", err)
	}
	if !offers {
		return "", badInput{"The class does not take that subject."}
	}
	return exam, nil
}

// bandFor is KJSEA's band for a Junior School score, which a sent band must match, or the teacher's four-level
// rubric judgement for any other class.
func bandFor(exam string, in Input) (string, error) {
	if exam != bandedExam {
		if !rubricLevels[in.RubricBandCode] {
			return "", badInput{"Send the rubric level: EE, ME, AE or BE."}
		}
		return in.RubricBandCode, nil
	}
	whole := math.Round(in.ScorePercent)
	if math.Abs(in.ScorePercent-whole)*centsPerPercent >= 1 {
		return "", badInput{"KJSEA's bands are set for whole-number scores: send the score without decimals."}
	}
	band, err := knec.KJSEABand(int(whole))
	if err != nil {
		return "", badInput{err.Error()}
	}
	if in.RubricBandCode != "" && in.RubricBandCode != band.Code {
		return "", badInput{fmt.Sprintf("KNEC's KJSEA table puts %v%% in %s.", whole, band.Code)}
	}
	return band.Code, nil
}

// checkStrand requires a strand of the class and subject once its strands are in Maple.
func checkStrand(ctx context.Context, q *dbgen.Queries, in Input) error {
	if in.TopicID == 0 {
		has, err := q.ClassSubjectHasStrands(ctx, dbgen.ClassSubjectHasStrandsParams{ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID})
		if err != nil {
			return fmt.Errorf("strands: %w", err)
		}
		if has {
			return badInput{"Name the KICD strand this task assessed."}
		}
		return nil
	}
	fits, err := q.StrandFits(ctx, dbgen.StrandFitsParams{TopicID: in.TopicID, ClassLevelID: in.ClassLevelID,
		SubjectID: in.SubjectID, SubtopicID: in.SubtopicID})
	if err != nil {
		return fmt.Errorf("strand: %w", err)
	}
	if !fits {
		return badInput{"That strand or sub-strand is not in this class's subject."}
	}
	return nil
}

func load(ctx context.Context, q *dbgen.Queries, filter dbgen.SBARecordsParams) ([]Record, error) {
	rows, err := q.SBARecords(ctx, filter)
	if err != nil {
		return nil, fmt.Errorf("SBA records: %w", err)
	}
	out := make([]Record, 0, len(rows))
	for _, r := range rows {
		rec := Record{ID: r.ID, LearnerID: r.AccountID, LearnerName: r.LearnerName, ClassLevelID: r.ClassLevelID,
			ClassName: r.ClassName, SubjectID: r.SubjectID, SubjectCode: r.SubjectCode, SubjectName: r.SubjectName,
			ExamCode: r.ExamCode, TopicID: r.TopicID, Strand: r.Strand, SubtopicID: r.SubtopicID, SubStrand: r.SubStrand,
			AcademicYear: r.AcademicYear, Term: r.Term, AssessmentType: r.AssessmentType, ScorePercent: r.ScorePercent,
			RubricBandCode: r.RubricBandCode, EvidenceURL: r.EvidenceUrl, RecordedBy: r.RecordedBy, CreatedAt: r.CreatedAt.Time}
		if r.KnecUploadedAt.Valid {
			at := r.KnecUploadedAt.Time
			rec.KNECUploadedAt = &at
		}
		out = append(out, rec)
	}
	return out, nil
}

func writeError(w http.ResponseWriter, err error) {
	var bad badInput
	switch {
	case errors.As(err, &bad):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad.msg)
	case errors.Is(err, errNoSchool):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such school.")
	case errors.Is(err, errForbidden):
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Only the school's teachers, leaders and examinations officer record school-based assessment.")
	case errors.Is(err, errNoLearner):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such learner at this school.")
	default:
		slog.Error("school-based assessment", "err", err)
		httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
	}
}
