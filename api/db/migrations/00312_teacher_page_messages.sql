-- +goose Up
-- Messages from a teacher's page (Edwin, 18 Dec 2026): a direct conversation between a teacher and a learner,
-- outside any school. The learner and every parent linked to them take part; parents need not confirm first.
ALTER TABLE msg_threads ALTER COLUMN school_id DROP NOT NULL;
ALTER TABLE msg_threads ADD COLUMN kind text NOT NULL DEFAULT 'school' CHECK (kind IN ('school', 'direct'));
ALTER TABLE msg_threads ADD CONSTRAINT msg_threads_school_kind CHECK (kind = 'direct' OR school_id IS NOT NULL);
-- One conversation per teacher and learner.
CREATE UNIQUE INDEX msg_threads_direct_pair ON msg_threads (staff_id, student_id) WHERE kind = 'direct';

-- +goose Down
DROP INDEX msg_threads_direct_pair;
DELETE FROM msg_threads WHERE kind = 'direct';
ALTER TABLE msg_threads DROP CONSTRAINT msg_threads_school_kind;
ALTER TABLE msg_threads DROP COLUMN kind;
ALTER TABLE msg_threads ALTER COLUMN school_id SET NOT NULL;
