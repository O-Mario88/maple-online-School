package activities

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Independence is what Python last worked out about a learner's independence on the outcomes one piece of work
// assesses (docs/learning-framework.md, step 7), with how fresh it is. It runs beside a learner's levels and marks
// and is never one of them.
type Independence struct {
	CalculationVersion string `json:"calculation_version"`
	// RefreshedAt is when the measures were last worked out; nil until they have been.
	RefreshedAt *time.Time `json:"refreshed_at"`
	// CurrentTo is when the newest assessment counted was recorded.
	CurrentTo *time.Time `json:"current_to"`
	// Awaiting is true while an assessment of the learner's is still to be counted.
	Awaiting bool                  `json:"awaiting"`
	Outcomes []IndependenceOutcome `json:"outcomes"`
}

// IndependenceOutcome is one outcome's measures exactly as Python wrote them; Evidence and Measures are null where
// nothing has been worked out for it.
type IndependenceOutcome struct {
	CompetencyID   int64           `json:"competency_id"`
	Description    string          `json:"description"`
	Evidence       json.RawMessage `json:"evidence"`
	LastEvidenceOn *string         `json:"last_evidence_on"`
	Measures       json.RawMessage `json:"measures"`
	Observed       bool            `json:"independent_application_observed"`
}

// independence reads the measures for a piece of work's learner, for whoever may assess the work.
func (s *store) independence(ctx context.Context, user identity.User, attempt int64) (Independence, error) {
	schools, err := s.teachingSchools(ctx, user.ID)
	if err != nil {
		return Independence{}, err
	}
	q := dbgen.New(s.pool)
	work, err := staffAttempt(ctx, q, attempt, schools, user.ID)
	if err != nil {
		return Independence{}, err
	}
	head, err := q.LearnerIndependence(ctx, work.Learner)
	if err != nil {
		return Independence{}, fmt.Errorf("learner independence: %w", err)
	}
	rows, err := q.AttemptIndependence(ctx, attempt)
	if err != nil {
		return Independence{}, fmt.Errorf("attempt independence: %w", err)
	}
	out := Independence{CalculationVersion: head.CalculationVersion, RefreshedAt: timeOf(head.RefreshedAt),
		CurrentTo: timeOf(head.SourceWatermark), Awaiting: head.Awaiting, Outcomes: make([]IndependenceOutcome, 0, len(rows))}
	for _, r := range rows {
		o := IndependenceOutcome{CompetencyID: r.CompetencyID, Description: r.Description, Evidence: rawOrNull(r.Evidence),
			Measures: rawOrNull(r.Measures), Observed: r.Observed}
		if r.LastEvidenceOn.Valid {
			day := r.LastEvidenceOn.Time.Format(time.DateOnly)
			o.LastEvidenceOn = &day
		}
		out.Outcomes = append(out.Outcomes, o)
	}
	return out, nil
}

func timeOf(t pgtype.Timestamptz) *time.Time {
	if !t.Valid {
		return nil
	}
	return &t.Time
}

func rawOrNull(b []byte) json.RawMessage {
	if len(b) == 0 {
		return json.RawMessage("null")
	}
	return b
}

func (s *Service) independence(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.independence(r.Context(), identity.UserFrom(r.Context()), id)
	write(w, http.StatusOK, out, err)
}
