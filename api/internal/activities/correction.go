package activities

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

const maxCorrectionReason = 500

// CorrectionInput is a corrected assessment of work already assessed, and why it is corrected.
type CorrectionInput struct {
	// Kind is what kind of error is corrected, from CorrectionKinds; "" for one of no named kind.
	Kind        string            `json:"kind"`
	Reason      string            `json:"reason"`
	Feedback    string            `json:"feedback"`
	Criteria    []CriterionResult `json:"criteria"`
	Scores      *GridScores       `json:"scores"`
	BasisScores []int16           `json:"basis_scores"`
}

// AssessmentRecord is one assessment made of an attempt, as the teachers who may assess it read the record: work
// returned, work assessed, and each correction with its reason. Superseded marks one a correction replaced.
type AssessmentRecord struct {
	ID               int64     `json:"id"`
	Outcome          string    `json:"outcome"`
	Feedback         string    `json:"feedback"`
	AssessedAt       time.Time `json:"assessed_at"`
	AssessorName     string    `json:"assessor_name"`
	CorrectionReason string    `json:"correction_reason"`
	// CorrectionKind is what kind of error a correction corrects; "" unless it is a correction that named one.
	CorrectionKind string `json:"correction_kind"`
	Superseded     bool   `json:"superseded"`
	// Score is the marks it gave and Max what the activity is marked out of; both null where it gave no marks.
	Score *int32 `json:"score"`
	Max   *int32 `json:"max"`
}

// CorrectionKinds are the kinds of error a correction may name, as the teacher's marking workspace lists them:
// a marking error, a wrong total, a valid alternative solution overlooked, a wrong reading of the rubric, evidence
// verified afterwards, a moderation adjustment, a wrong competency level, or another.
var CorrectionKinds = []string{"marking_error", "total_miscalculated", "valid_alternative", "rubric_interpretation",
	"missing_evidence", "moderation", "competency_level", "other"}

// CheckReason needs words for why an assessment is corrected.
func CheckReason(reason string) (string, error) {
	reason = strings.TrimSpace(reason)
	switch {
	case reason == "":
		return "", bad("Say why the assessment is being corrected.")
	case len(reason) > maxCorrectionReason:
		return "", bad("Keep the reason under %d characters.", maxCorrectionReason)
	}
	return reason, nil
}

// assessmentRecords reads every assessment made of an attempt, the first one first.
func assessmentRecords(ctx context.Context, q *dbgen.Queries, attempt int64, max *int32) ([]AssessmentRecord, error) {
	rows, err := q.AttemptAssessments(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("attempt assessments: %w", err)
	}
	out := make([]AssessmentRecord, 0, len(rows))
	for _, r := range rows {
		record := AssessmentRecord{ID: r.ID, Outcome: r.Outcome, Feedback: r.Feedback, AssessedAt: r.AssessedAt.Time,
			AssessorName: r.AssessorName, CorrectionReason: r.CorrectionReason, CorrectionKind: r.CorrectionKind, Superseded: r.Superseded}
		if r.Score >= 0 && max != nil {
			score := r.Score
			record.Score, record.Max = &score, max
		}
		out = append(out, record)
	}
	return out, nil
}

// correct replaces the assessment of assessed work with a corrected one. The assessment it replaces and that
// assessment's competency evidence stay on record and stop counting; the corrected evidence stands at the time the
// first was recorded, because it corrects the record of that work and is not new learning. Whoever may assess the
// work may correct it, and must say why.
func (s *store) correct(ctx context.Context, user identity.User, id int64, in CorrectionInput) (StaffAttempt, error) {
	schools, err := teachingSchools(ctx, dbgen.New(s.pool), user.ID)
	if err != nil {
		return StaffAttempt{}, err
	}
	var out StaffAttempt
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		work, err := staffAttempt(ctx, q, id, schools, user.ID)
		if err != nil {
			return err
		}
		team, err := lockGroup(ctx, q, work)
		if err != nil {
			return err
		}
		if in.Criteria, err = withTeamMarks(ctx, q, team, work.Activity.Rubric.Criteria, in.Criteria, user.ID); err != nil {
			return err
		}
		if err := correctWork(ctx, tx, user, work, in); err != nil {
			return err
		}
		out, err = staffAttempt(ctx, q, id, schools, user.ID)
		return err
	})
	return out, err
}

// correctWork replaces the assessment that stands of one learner's work, in the caller's transaction.
func correctWork(ctx context.Context, tx pgx.Tx, user identity.User, work StaffAttempt, in CorrectionInput) error {
	q := dbgen.New(tx)
	status, err := q.LockAttemptByID(ctx, work.ID)
	if err != nil {
		return fmt.Errorf("lock attempt: %w", err)
	}
	if status != "assessed" {
		return bad("Only assessed work can be corrected.")
	}
	reason, err := CheckReason(in.Reason)
	if err != nil {
		return err
	}
	if in.Kind != "" && !slices.Contains(CorrectionKinds, in.Kind) {
		return bad("Choose the kind of correction from the list.")
	}
	given, err := CheckAssessment(AssessmentInput{Outcome: "assessed", Feedback: in.Feedback, Criteria: in.Criteria, Scores: in.Scores,
		BasisScores: in.BasisScores}, stored(work.Activity.Rubric.Criteria), work.Activity.AllowRevision, work.Activity.Rubric.ScoreGrid != nil)
	if err != nil {
		return err
	}
	if err := CheckBasisScores(given.BasisScores, len(work.Activity.Rubric.Bases), given.Outcome); err != nil {
		return err
	}
	earlier, err := q.LatestAssessment(ctx, work.ID)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && earlier.Outcome != "assessed") {
		return bad("Only assessed work can be corrected.")
	}
	if err != nil {
		return fmt.Errorf("latest assessment: %w", err)
	}
	if err := q.SupersedeAssessment(ctx, earlier.ID); err != nil {
		return fmt.Errorf("supersede assessment: %w", err)
	}
	recorded, err := q.SupersedeEvidence(ctx, dbgen.SupersedeEvidenceParams{SourceKind: evidenceSource[work.Activity.Kind], SourceID: earlier.ID})
	if err != nil {
		return fmt.Errorf("supersede evidence: %w", err)
	}
	assessor := pgtype.Int8{Int64: user.ID, Valid: true}
	scores := scoreColumns(given.Scores)
	x, err := q.AddAssessment(ctx, dbgen.AddAssessmentParams{AttemptID: work.ID, AssessorID: assessor, Outcome: given.Outcome,
		Feedback: given.Feedback, ScoreRelevance: scores[0], ScoreAccuracy: scores[1], ScoreCoherence: scores[2], ScoreExcellence: scores[3],
		BasisScores: given.BasisScores, SupersedesID: pgtype.Int8{Int64: earlier.ID, Valid: true}, CorrectionReason: reason, CorrectionKind: in.Kind})
	if err != nil {
		return fmt.Errorf("add corrected assessment: %w", err)
	}
	if err := recordResults(ctx, q, x, work, given, assessor, recorded); err != nil {
		return err
	}
	if err := studyrecs.SettleWork(ctx, tx, evidenceSource[work.Activity.Kind], x); err != nil {
		return err
	}
	return tellAssessed(ctx, q, work.ID, user.ID, corrected)
}

func (s *Service) correct(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in CorrectionInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the reason, the feedback and a level for each criterion.")
		return
	}
	out, err := s.store.correct(r.Context(), identity.UserFrom(r.Context()), id, in)
	write(w, http.StatusCreated, out, err)
}
