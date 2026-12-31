-- +goose Up
-- Every version of a milestone and of the final report as a team handed it in (audit of 24 December 2026, F-24). The
-- team's working copy stays where it was; what was handed in is added here and never changed. milestone_id is null for
-- the final report.
CREATE TABLE project_work_versions (
    id           bigserial   PRIMARY KEY,
    team_id      bigint      NOT NULL REFERENCES project_teams(id) ON DELETE CASCADE,
    milestone_id bigint      REFERENCES project_milestones(id) ON DELETE CASCADE,
    version      integer     NOT NULL CHECK (version > 0),
    body         text        NOT NULL CHECK (length(body) <= 20000),
    handed_in_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    handed_in_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (team_id, milestone_id, version)
);
CREATE INDEX project_work_versions_milestone ON project_work_versions (milestone_id) WHERE milestone_id IS NOT NULL;
CREATE INDEX project_work_versions_by ON project_work_versions (handed_in_by) WHERE handed_in_by IS NOT NULL;

-- What stands today is the latest version; the text of any earlier one was replaced before now and can't be told. A
-- milestone is handed in again only after its teacher asked for more, so the reviews say which version this is.
INSERT INTO project_work_versions (team_id, milestone_id, version, body, handed_in_by, handed_in_at)
SELECT w.team_id, w.milestone_id,
       1 + (SELECT count(*) FROM project_reviews r WHERE r.team_id = w.team_id AND r.milestone_id = w.milestone_id AND r.decision = 'needs_work'),
       w.evidence, w.saved_by, w.submitted_at
FROM project_milestone_work w
WHERE w.status IN ('submitted', 'accepted');

INSERT INTO project_work_versions (team_id, milestone_id, version, body, handed_in_at)
SELECT t.id, NULL, t.final_submissions, t.final_report, t.final_submitted_at
FROM project_teams t
WHERE t.status IN ('final_submitted', 'completed') AND t.final_submissions > 0;

-- +goose Down
DROP TABLE project_work_versions;
