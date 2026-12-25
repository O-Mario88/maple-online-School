-- +goose Up
-- Group work for a study squad (Edwin, 24 December 2026). It is a class's group project given to the squad: the squad
-- becomes one of the project's teams, so its work is handed in and marked where every project is. A draft may be set
-- aside for a squad; its team is made when the project is published.
CREATE TABLE study_squad_projects (
    squad_id    bigint      NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    activity_id bigint      NOT NULL REFERENCES learning_activities(id) ON DELETE CASCADE,
    team_id     bigint      UNIQUE REFERENCES project_teams(id) ON DELETE SET NULL,
    given_by    bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    given_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (squad_id, activity_id)
);
CREATE INDEX study_squad_projects_activity ON study_squad_projects (activity_id);

-- When a teacher last asked a member for their own part.
ALTER TABLE project_team_members ADD COLUMN reminded_at timestamptz;

-- +goose Down
ALTER TABLE project_team_members DROP COLUMN reminded_at;
DROP TABLE study_squad_projects;
