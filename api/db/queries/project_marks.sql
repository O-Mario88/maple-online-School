-- Marks a team shares, and members' questions about who did what (activities/project_marks.go).

-- name: TeamMarksOf :many
SELECT m.criterion_id, m.level, m.marks, m.comment, m.reason, m.marked_at, COALESCE(u.full_name, '')::text AS marked_by_name
FROM project_team_marks m
JOIN assessment_rubric_criteria c ON c.id = m.criterion_id
LEFT JOIN accounts_user u ON u.id = m.marked_by
WHERE m.team_id = $1 AND m.superseded_at IS NULL
ORDER BY c.position;

-- name: AddTeamMark :exec
INSERT INTO project_team_marks (team_id, criterion_id, level, marks, comment, reason, marked_by)
VALUES (sqlc.arg(team_id), sqlc.arg(criterion_id), sqlc.arg(level), sqlc.narg(marks), sqlc.arg(comment), sqlc.arg(reason), sqlc.arg(marked_by)::bigint);

-- name: SupersedeTeamMark :exec
UPDATE project_team_marks SET superseded_at = now()
WHERE team_id = sqlc.arg(team_id) AND criterion_id = sqlc.arg(criterion_id) AND superseded_at IS NULL;

-- name: SupersedeTeamMarks :exec
-- The report they were given for is going back to the team.
UPDATE project_team_marks SET superseded_at = now() WHERE team_id = $1 AND superseded_at IS NULL;

-- name: ActivityAuthor :one
SELECT created_by FROM learning_activities WHERE id = $1;

-- name: ContributionQuestionsOf :many
-- A team's questions, or (with a learner) that member's own.
SELECT c.id, c.learner_id, u.full_name::text AS name, c.body, c.asked_at, c.answer, c.answered_at, COALESCE(t.full_name, '')::text AS answered_by_name
FROM project_contribution_questions c
JOIN accounts_user u ON u.id = c.learner_id
LEFT JOIN accounts_user t ON t.id = c.answered_by
WHERE c.team_id = sqlc.arg(team_id) AND (sqlc.arg(learner_id)::bigint = 0 OR c.learner_id = sqlc.arg(learner_id)::bigint)
ORDER BY c.asked_at, c.id;

-- name: AskContributionQuestion :execrows
INSERT INTO project_contribution_questions (team_id, learner_id, body)
VALUES (sqlc.arg(team_id), sqlc.arg(learner_id), sqlc.arg(body))
ON CONFLICT (team_id, learner_id) WHERE answered_at IS NULL DO NOTHING;

-- name: AnswerContributionQuestion :one
UPDATE project_contribution_questions SET answer = sqlc.arg(answer), answered_by = sqlc.arg(teacher)::bigint, answered_at = now()
WHERE id = sqlc.arg(id) AND team_id = sqlc.arg(team_id) AND answered_at IS NULL
RETURNING learner_id;

-- name: OpenContributionQuestion :one
-- The first name of a member whose question about who did what still waits, '' for none.
SELECT COALESCE((SELECT split_part(u.full_name, ' ', 1) FROM project_contribution_questions c JOIN accounts_user u ON u.id = c.learner_id
    WHERE c.team_id = $1 AND c.answered_at IS NULL ORDER BY c.asked_at LIMIT 1), '')::text;
