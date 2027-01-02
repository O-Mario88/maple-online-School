-- +goose Up
-- A topic is judged for teaching by what a learner's marked work was given (Edwin's rule of 2 January 2027: from two
-- marked pieces). weighted_mastery_score is another thing: how much of the evidence asked for is at the standard, which
-- work not done yet keeps low. marked_average is the average of all the marked work and marked_pieces how many there are.
ALTER TABLE learner_skill_mastery
    ADD COLUMN marked_average numeric(6, 3) CHECK (marked_average BETWEEN 0 AND 100),
    ADD COLUMN marked_pieces integer NOT NULL DEFAULT 0 CHECK (marked_pieces >= 0);

-- What is stored already is worked out again from the learners' own records, as after any new mark.
INSERT INTO analytics_processing_events (event_id, event_type, learner_id, assessment_id)
SELECT DISTINCT 'evidence-' || learner_id, 'evidence_changed', learner_id, '' FROM learner_skill_mastery WHERE source_evidence_json <> '[]'::jsonb
ON CONFLICT (event_id) DO UPDATE SET revision = analytics_processing_events.revision + 1,
    status = 'pending', attempts = 0, last_error = '', occurred_at = now(), next_attempt_at = now();

-- +goose Down
ALTER TABLE learner_skill_mastery DROP COLUMN marked_pieces, DROP COLUMN marked_average;
