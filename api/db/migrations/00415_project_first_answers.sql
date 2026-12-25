-- +goose Up
-- Think first, then work together (audit of 24 December 2026, F-69). A group project may ask every member a question
-- to answer alone; until they have, they do not see what the team wrote. An answer is kept as it was first given.
ALTER TABLE project_briefs ADD COLUMN first_question text NOT NULL DEFAULT '' CHECK (length(first_question) <= 1000);

CREATE TABLE project_first_answers (
    team_id    bigint NOT NULL,
    learner_id bigint NOT NULL,
    body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
    given_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (team_id, learner_id),
    FOREIGN KEY (team_id, learner_id) REFERENCES project_team_members(team_id, learner_id) ON DELETE CASCADE
);
CREATE INDEX project_first_answers_learner ON project_first_answers (learner_id);

-- Who had which part of a team's work, and when it changed.
CREATE TABLE project_role_changes (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id    bigint NOT NULL,
    learner_id bigint NOT NULL,
    was        text NOT NULL CHECK (length(was) <= 300),
    became     text NOT NULL CHECK (length(became) <= 300),
    changed_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    changed_at timestamptz NOT NULL DEFAULT now(),
    CHECK (was <> became),
    FOREIGN KEY (team_id, learner_id) REFERENCES project_team_members(team_id, learner_id) ON DELETE CASCADE
);
CREATE INDEX project_role_changes_team ON project_role_changes (team_id, id);
CREATE INDEX project_role_changes_learner ON project_role_changes (learner_id, team_id);
CREATE INDEX project_role_changes_by ON project_role_changes (changed_by) WHERE changed_by IS NOT NULL;

-- +goose Down
DROP TABLE project_role_changes;
DROP TABLE project_first_answers;
ALTER TABLE project_briefs DROP COLUMN first_question;
