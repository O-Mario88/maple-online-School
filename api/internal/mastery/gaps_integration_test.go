package mastery

import (
	"context"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/masteryqueue"
)

// The gaps the engine finds are kept with the learner's Skill Tree, so a teacher's heatmap names the ones the learner's
// own page does; one it no longer finds is closed, and one of a subject it wasn't asked about is left alone (audit A11).
func TestTheGapsOnALearnersPageAreKept(t *testing.T) {
	w := newOutboxWorld(t)
	ctx := context.Background()
	t.Cleanup(func() { _, _ = w.Pool.Exec(ctx, `DELETE FROM learner_learning_gaps WHERE learner_id = $1`, w.learner) })
	w.run(`INSERT INTO learner_learning_gaps (learner_id, gap_code, skill_code, subject_key, category, severity, summary)
		VALUES ($1, 'gap-other', 'skill-subject-0-t0', 'subject-0', 'application', 'low', 'Another subject')`, w.learner)
	open := func(code string) int64 {
		return w.id(`SELECT count(*) FROM learner_learning_gaps WHERE learner_id = $1 AND gap_code = $2 AND resolved_at IS NULL`, w.learner, code)
	}
	skill := map[string]any{"skill_id": w.skill, "subject_key": "subject-1", "status": "developing", "score_so_far": 47.5, "marked_average": 61.0, "marked_pieces": 3.0}
	gap := map[string]any{"gap_id": "gap-skill", "skill_id": w.skill, "subject_key": "subject-1", "category": "problem_solving",
		"severity": "medium", "summary": "Below the standard", "supporting_evidence_ids": []any{"12"}}
	keep := func(gaps ...any) {
		t.Helper()
		if err := keepSkillSnapshots(ctx, w.Pool, w.learner, map[string]any{"skills": []any{skill}, "learning_gaps": gaps}); err != nil {
			t.Fatal(err)
		}
	}
	keep(gap)
	if open("gap-skill") != 1 || open("gap-other") != 1 {
		t.Fatalf("gaps kept: %d and %d, want both open", open("gap-skill"), open("gap-other"))
	}
	if n := w.id(`SELECT round(score_so_far)::bigint FROM learner_skill_mastery WHERE learner_id = $1 AND skill_code = $2`, w.learner, w.skill); n != 48 {
		t.Fatalf("score so far = %d, want 48", n)
	}
	if n := w.id(`SELECT round(marked_average)::bigint * 10 + marked_pieces FROM learner_skill_mastery WHERE learner_id = $1 AND skill_code = $2`, w.learner, w.skill); n != 613 {
		t.Fatalf("marked work = %d, want an average of 61 over 3 pieces", n)
	}
	keep()
	if open("gap-skill") != 0 || open("gap-other") != 1 {
		t.Fatal("a gap no longer found is still open, or another subject's was closed")
	}
	keep(gap)
	if open("gap-skill") != 1 {
		t.Fatal("a gap found again stays closed")
	}
}

// Work Maple marks itself, an exercise or a paper, works the Skill Tree out again too, with nobody opening it.
func TestWorkMapleMarksUpdatesTheSkillTree(t *testing.T) {
	w := newOutboxWorld(t)
	w.run(`DELETE FROM analytics_processing_events WHERE learner_id = $1`, w.learner)
	for range 2 {
		if err := masteryqueue.Changed(context.Background(), w.Pool, w.learner); err != nil {
			t.Fatal(err)
		}
	}
	if n := w.id(`SELECT count(*) FROM analytics_processing_events WHERE learner_id = $1 AND status = 'pending'`, w.learner); n != 1 {
		t.Fatalf("%d events wait, want one for the learner", n)
	}
	w.flush()
	if got := w.mastery(); got != 90 {
		t.Fatalf("mastery = %v, want 90", got)
	}
}
