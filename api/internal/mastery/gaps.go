package mastery

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5"
)

// learningGap is a gap as the engine answers with it.
type learningGap struct {
	ID       string   `json:"gap_id"`
	Skill    string   `json:"skill_id"`
	Subject  string   `json:"subject_key"`
	Category string   `json:"category"`
	Severity string   `json:"severity"`
	Summary  string   `json:"summary"`
	Evidence []string `json:"supporting_evidence_ids"`
}

// keepGaps keeps the gaps the engine found in the skills it was asked about, and closes those of these skills it no
// longer finds. A gap in another skill is left as it is.
func keepGaps(ctx context.Context, tx pgx.Tx, learner int64, skills []string, out map[string]any) error {
	raw, err := json.Marshal(out["learning_gaps"])
	if err != nil {
		return fmt.Errorf("the learner's gaps: %w", err)
	}
	var gaps []learningGap
	if err := json.Unmarshal(raw, &gaps); err != nil {
		return fmt.Errorf("the learner's gaps: %w", err)
	}
	found := make([]string, 0, len(gaps))
	for _, g := range gaps {
		evidence, err := json.Marshal(append([]string{}, g.Evidence...))
		if err != nil {
			return fmt.Errorf("evidence of gap %s: %w", g.ID, err)
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO learner_learning_gaps (learner_id, gap_code, skill_code, subject_key, category, severity, summary, evidence_refs)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
			ON CONFLICT (learner_id, gap_code) DO UPDATE SET
				skill_code = EXCLUDED.skill_code, subject_key = EXCLUDED.subject_key, category = EXCLUDED.category,
				severity = EXCLUDED.severity, summary = EXCLUDED.summary, evidence_refs = EXCLUDED.evidence_refs, resolved_at = NULL,
				detected_at = CASE WHEN learner_learning_gaps.resolved_at IS NULL THEN learner_learning_gaps.detected_at ELSE now() END`,
			learner, g.ID, g.Skill, g.Subject, g.Category, g.Severity, g.Summary, string(evidence)); err != nil {
			return fmt.Errorf("keep gap %s: %w", g.ID, err)
		}
		found = append(found, g.ID)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE learner_learning_gaps SET resolved_at = now()
		WHERE learner_id = $1 AND resolved_at IS NULL AND skill_code = ANY($2) AND NOT gap_code = ANY($3)`, learner, skills, found); err != nil {
		return fmt.Errorf("close the learner's gaps: %w", err)
	}
	return nil
}
