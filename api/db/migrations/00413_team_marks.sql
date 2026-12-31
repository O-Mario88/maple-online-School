-- +goose Up
-- A group project's marks (audit of 24 December 2026, F-66). A line of its rubric may mark what the team made together
-- ('team') or a member's own contribution ('contribution'); every other line marks what a member shows alone.
ALTER TABLE assessment_rubric_criteria DROP CONSTRAINT assessment_rubric_criteria_aspect_check;
ALTER TABLE assessment_rubric_criteria ADD CONSTRAINT assessment_rubric_criteria_aspect_check
    CHECK (aspect IN ('', 'understanding', 'evidence', 'reasoning', 'application', 'writing', 'team', 'contribution'));

-- The mark on each of the team's lines, given once for everyone. A change keeps the one it replaced, with its reason.
CREATE TABLE project_team_marks (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id       bigint NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    criterion_id  bigint NOT NULL REFERENCES assessment_rubric_criteria(id) ON DELETE CASCADE,
    level         text NOT NULL CHECK (level IN ('further_practice', 'developing', 'demonstrating')),
    marks         smallint CHECK (marks BETWEEN 0 AND 100),
    comment       text NOT NULL DEFAULT '' CHECK (length(comment) <= 1000),
    reason        text NOT NULL DEFAULT '' CHECK (length(reason) <= 500),
    marked_by     bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    marked_at     timestamptz NOT NULL DEFAULT now(),
    superseded_at timestamptz
);
CREATE UNIQUE INDEX project_team_marks_standing ON project_team_marks (team_id, criterion_id) WHERE superseded_at IS NULL;
CREATE INDEX project_team_marks_criterion ON project_team_marks (criterion_id);
CREATE INDEX project_team_marks_by ON project_team_marks (marked_by) WHERE marked_by IS NOT NULL;

-- A member's private word to their teacher that the record of who did what is wrong, and the teacher's answer. Nobody
-- in the team is assessed while one is open.
CREATE TABLE project_contribution_questions (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    team_id     bigint NOT NULL,
    learner_id  bigint NOT NULL,
    body        text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    asked_at    timestamptz NOT NULL DEFAULT now(),
    answer      text NOT NULL DEFAULT '' CHECK (length(answer) <= 2000),
    answered_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    answered_at timestamptz,
    CHECK ((answered_at IS NULL) = (answer = '')),
    FOREIGN KEY (team_id, learner_id) REFERENCES project_team_members(team_id, learner_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX project_contribution_questions_open ON project_contribution_questions (team_id, learner_id) WHERE answered_at IS NULL;
CREATE INDEX project_contribution_questions_learner ON project_contribution_questions (learner_id, team_id);
CREATE INDEX project_contribution_questions_answered ON project_contribution_questions (answered_by) WHERE answered_by IS NOT NULL;

-- +goose Down
DROP TABLE project_contribution_questions;
DROP TABLE project_team_marks;
UPDATE assessment_rubric_criteria SET aspect = '' WHERE aspect IN ('team', 'contribution');
ALTER TABLE assessment_rubric_criteria DROP CONSTRAINT assessment_rubric_criteria_aspect_check;
ALTER TABLE assessment_rubric_criteria ADD CONSTRAINT assessment_rubric_criteria_aspect_check
    CHECK (aspect IN ('', 'understanding', 'evidence', 'reasoning', 'application', 'writing'));
