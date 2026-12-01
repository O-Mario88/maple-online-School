-- +goose Up
-- Recommendations come from risk (internal/ops, Module B): each one is about one learner, and a key says
-- what it suggests (a topic's remedial set, a subject's tutors, an intervention), so nobody is offered the
-- same thing twice, even after they dismiss it. It is decided by a person: accepted or dismissed.
ALTER TABLE ops.recommendations
    ADD COLUMN student_id  bigint REFERENCES accounts_user(id) ON DELETE CASCADE,
    ADD COLUMN dedupe_key  text,
    ADD COLUMN decided_at  timestamptz;
UPDATE ops.recommendations SET dedupe_key = 'legacy:' || id WHERE dedupe_key IS NULL;
ALTER TABLE ops.recommendations ALTER COLUMN dedupe_key SET NOT NULL;
CREATE UNIQUE INDEX recommendations_once ON ops.recommendations (target_user_id, dedupe_key);
CREATE INDEX recommendations_inbox ON ops.recommendations (target_user_id, status, created_at DESC);

-- +goose Down
DROP INDEX ops.recommendations_inbox;
DROP INDEX ops.recommendations_once;
ALTER TABLE ops.recommendations DROP COLUMN decided_at, DROP COLUMN dedupe_key, DROP COLUMN student_id;
