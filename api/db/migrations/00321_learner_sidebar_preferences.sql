-- +goose Up
-- A learner's menu state, kept apart for each learning context (the learner navigation standard, 18 Dec 2026): their
-- independent learning on Maple (institution_id NULL) and each school whose classes they are enrolled in. It holds
-- only the menu's own state: no marks, work, fees or permissions. Revision guards against lost writes: a save names
-- the revision it read and fails if another save came first.
--
-- There is no foreign key to an enrolment: the API checks an active class enrolment (or active learner place) at an
-- active school on every read and write, so a learner who has left a school can no longer read that school's row.
CREATE TABLE IF NOT EXISTS learner_sidebar_preferences (
    id              BIGINT      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         BIGINT      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    institution_id  BIGINT      NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    collapsed       BOOLEAN     NOT NULL DEFAULT false,
    expanded_groups TEXT[]      NOT NULL DEFAULT '{}',
    revision        BIGINT      NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per context: the independent one, and one per school.
CREATE UNIQUE INDEX IF NOT EXISTS learner_sidebar_preferences_independent_key
    ON learner_sidebar_preferences (user_id) WHERE institution_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS learner_sidebar_preferences_school_key
    ON learner_sidebar_preferences (user_id, institution_id) WHERE institution_id IS NOT NULL;

-- +goose Down
DROP TABLE IF EXISTS learner_sidebar_preferences;
