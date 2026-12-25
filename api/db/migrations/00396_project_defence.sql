-- +goose Up
-- The final defence of a project (docs/learning-framework.md): a teacher may end a project with one question every
-- member answers for themselves once the team's final report is handed in, in writing or aloud to the teacher.
-- '' asks for none.
ALTER TABLE project_briefs ADD COLUMN defence_question text NOT NULL DEFAULT '' CHECK (length(defence_question) <= 1000);

-- One defence for each member and each hand-in of the final report: a report sent back is defended again. question is
-- the one they were asked; a spoken defence is what the teacher who heard it wrote down. A defence that is in never
-- changes; not_given is the teacher's reason for having none, and gives way to a defence that comes later.
CREATE TABLE project_defences (
    team_id      bigint      NOT NULL,
    learner_id   bigint      NOT NULL,
    submission   integer     NOT NULL CHECK (submission > 0),
    question     text        NOT NULL CHECK (length(question) BETWEEN 1 AND 1000),
    mode         text        NOT NULL CHECK (mode IN ('written', 'spoken', 'not_given')),
    answer       text        NOT NULL CHECK (length(answer) BETWEEN 1 AND 4000),
    recorded_by  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (team_id, learner_id, submission),
    FOREIGN KEY (team_id, learner_id) REFERENCES project_team_members (team_id, learner_id) ON DELETE CASCADE
);
CREATE INDEX project_defences_recorded_by ON project_defences (recorded_by) WHERE recorded_by IS NOT NULL;

-- +goose Down
DROP TABLE project_defences;
ALTER TABLE project_briefs DROP COLUMN defence_question;
