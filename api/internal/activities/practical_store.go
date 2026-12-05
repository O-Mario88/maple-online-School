package activities

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// PracticalBrief is a practical's brief as it is read (docs/curriculum-cbc.md, phase 5c). The procedure is the
// activity's tasks and the materials its materials.
type PracticalBrief struct {
	Objectives  []string `json:"objectives"`
	Preparation string   `json:"preparation"`
	Safety      string   `json:"safety"`
	Supervision string   `json:"supervision"`
	Alternative string   `json:"alternative"`
}

// Verification is how a teacher saw a learner carry out a practical.
type Verification struct {
	Method          string    `json:"method"`
	AlternativeUsed bool      `json:"alternative_used"`
	Note            string    `json:"note"`
	VerifiedBy      string    `json:"verified_by"`
	VerifiedAt      time.Time `json:"verified_at"`
}

func writePracticalBrief(ctx context.Context, q *dbgen.Queries, id int64, p *PracticalInput) error {
	if err := q.UpsertPracticalBrief(ctx, dbgen.UpsertPracticalBriefParams{ActivityID: id, Objectives: p.Objectives,
		Preparation: p.Preparation, Safety: p.Safety, Supervision: p.Supervision, Alternative: p.Alternative}); err != nil {
		return fmt.Errorf("practical brief: %w", err)
	}
	return nil
}

func loadPracticalBrief(ctx context.Context, q *dbgen.Queries, id int64) (*PracticalBrief, error) {
	b, err := q.PracticalBriefOf(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("practical brief: %w", err)
	}
	return &PracticalBrief{Objectives: b.Objectives, Preparation: b.Preparation, Safety: b.Safety, Supervision: b.Supervision,
		Alternative: b.Alternative}, nil
}

// loadVerification is the attempt's verification, or nil when nobody has recorded one.
func loadVerification(ctx context.Context, q *dbgen.Queries, attempt int64) (*Verification, error) {
	v, err := q.PracticalVerificationOf(ctx, attempt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("practical verification: %w", err)
	}
	return &Verification{Method: v.Method, AlternativeUsed: v.AlternativeUsed, Note: v.Note, VerifiedBy: v.VerifierName,
		VerifiedAt: v.VerifiedAt.Time}, nil
}

// verify checks the teacher's verification against the practical and records it when there is one.
func verify(ctx context.Context, q *dbgen.Queries, work StaffAttempt, in AssessmentInput, teacher pgtype.Int8) error {
	supervised := work.Activity.Practical != nil && work.Activity.Practical.Supervision == SupervisionSupervised
	v, err := CheckVerification(in.Verification, work.Activity.Kind, supervised, work.Verification != nil, in.Outcome)
	if err != nil || v == nil {
		return err
	}
	if err := q.UpsertPracticalVerification(ctx, dbgen.UpsertPracticalVerificationParams{AttemptID: work.ID, Method: v.Method,
		AlternativeUsed: v.AlternativeUsed, Note: v.Note, VerifiedBy: teacher}); err != nil {
		return fmt.Errorf("record verification: %w", err)
	}
	return nil
}
