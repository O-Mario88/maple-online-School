-- +goose Up
-- A school teacher's sidebar preferences, kept apart for each school they teach at (Edwin's institution teacher
-- navigation proposal, 15 Dec 2026). It holds only the menu's own state: no learner data, grades, permissions or
-- badge counts. Revision guards against lost writes: a save names the revision it read and fails if another save
-- came first.
--
-- A teacher can hold several roles at one school, so there is no foreign key to a single membership row. The API
-- checks an active teaching membership on every read and write instead, so a revoked teacher's row stays unread.
CREATE TABLE IF NOT EXISTS teacher_sidebar_preferences (
    user_id         BIGINT      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    institution_id  BIGINT      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    collapsed       BOOLEAN     NOT NULL DEFAULT false,
    expanded_groups TEXT[]      NOT NULL DEFAULT '{}',
    revision        BIGINT      NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, institution_id)
);

-- +goose Down
DROP TABLE IF EXISTS teacher_sidebar_preferences;
