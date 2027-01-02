-- Project Work (docs/curriculum-cbc.md, phase 5b): a project's brief and milestones, the teams carrying it out, their
-- work, journal and the teacher's reviews.

-- name: UpsertProjectBrief :exec
INSERT INTO project_briefs (activity_id, project_type, grouping, group_size, objectives, weeks, safety, reflection_prompt, proposal_required,
    driving_question, defence_question, first_question)
VALUES (sqlc.arg(activity_id), sqlc.arg(project_type), sqlc.arg(grouping), sqlc.narg(group_size), sqlc.arg(objectives),
    sqlc.narg(weeks), sqlc.arg(safety), sqlc.arg(reflection_prompt), sqlc.arg(proposal_required), sqlc.arg(driving_question),
    sqlc.arg(defence_question), sqlc.arg(first_question))
ON CONFLICT (activity_id) DO UPDATE SET project_type = EXCLUDED.project_type, grouping = EXCLUDED.grouping,
    group_size = EXCLUDED.group_size, objectives = EXCLUDED.objectives, weeks = EXCLUDED.weeks, safety = EXCLUDED.safety,
    reflection_prompt = EXCLUDED.reflection_prompt, proposal_required = EXCLUDED.proposal_required,
    driving_question = EXCLUDED.driving_question, defence_question = EXCLUDED.defence_question,
    first_question = EXCLUDED.first_question;

-- name: ProjectBriefOf :one
SELECT * FROM project_briefs WHERE activity_id = $1;

-- name: ClearProjectMilestones :exec
DELETE FROM project_milestones WHERE activity_id = $1;

-- name: AddProjectMilestone :exec
INSERT INTO project_milestones (activity_id, position, title, description, evidence_kind, due_on)
VALUES (sqlc.arg(activity_id), sqlc.arg(position), sqlc.arg(title), sqlc.arg(description), sqlc.arg(evidence_kind), sqlc.narg(due_on));

-- name: ProjectMilestonesOf :many
SELECT * FROM project_milestones WHERE activity_id = $1 ORDER BY position;

-- name: LearnerProjects :many
-- A class and subject's projects the learner may see, with their team's status ('' before they have one) and how
-- many of its milestones the team has handed in.
SELECT a.id, a.title, a.framing, a.origin, a.status, a.due_at, a.published_at, b.project_type, b.grouping, b.weeks,
       coalesce(t.status, '')::text AS team_status,
       (SELECT count(*) FROM project_milestones pm WHERE pm.activity_id = a.id)::int AS milestones,
       (SELECT count(*) FROM project_milestone_work w WHERE w.team_id = t.id AND w.status IN ('submitted', 'accepted'))::int AS handed_in,
       learning_activity_outcomes_verified(a.id)::boolean AS outcomes_verified
FROM learning_activities a
JOIN project_briefs b ON b.activity_id = a.id
LEFT JOIN project_team_members m ON m.learner_id = sqlc.arg(learner_id)
    AND m.team_id IN (SELECT pt.id FROM project_teams pt WHERE pt.activity_id = a.id)
LEFT JOIN project_teams t ON t.id = m.team_id
WHERE a.kind = 'project' AND a.class_level_id = sqlc.arg(class_level_id) AND a.subject_id = sqlc.arg(subject_id)
  AND (a.status = 'published' OR (a.status = 'archived' AND t.id IS NOT NULL))
  AND (a.origin = 'maple' OR a.institution_id = ANY(sqlc.arg(schools)::bigint[]))
ORDER BY a.published_at DESC NULLS LAST, a.id DESC;

-- name: CreateTeam :one
INSERT INTO project_teams (activity_id, name, status, created_by)
VALUES (sqlc.arg(activity_id), sqlc.arg(name), sqlc.arg(status), sqlc.narg(created_by))
RETURNING id;

-- name: CreateMemberAttempt :one
INSERT INTO activity_attempts (activity_id, learner_id) VALUES (sqlc.arg(activity_id), sqlc.arg(learner_id))
ON CONFLICT (activity_id, learner_id) DO NOTHING
RETURNING id;

-- name: AddTeamMember :exec
INSERT INTO project_team_members (team_id, learner_id, attempt_id, responsibility)
VALUES (sqlc.arg(team_id), sqlc.arg(learner_id), sqlc.arg(attempt_id), sqlc.arg(responsibility));

-- name: SetMemberResponsibility :execrows
-- Changes a member's part and records what it was; one that is already so is left alone. The caller holds the team.
WITH was AS (
    SELECT m.team_id, m.learner_id, m.responsibility FROM project_team_members m
    WHERE m.team_id = sqlc.arg(team_id) AND m.learner_id = sqlc.arg(learner_id) AND m.responsibility <> sqlc.arg(responsibility)
), changed AS (
    UPDATE project_team_members m SET responsibility = sqlc.arg(responsibility) FROM was
    WHERE m.team_id = was.team_id AND m.learner_id = was.learner_id
)
INSERT INTO project_role_changes (team_id, learner_id, was, became, changed_by)
SELECT was.team_id, was.learner_id, was.responsibility, sqlc.arg(responsibility), sqlc.arg(changed_by)::bigint FROM was;

-- name: RoleChangesOf :many
SELECT c.learner_id, u.full_name::text AS name, c.was, c.became, c.changed_at, COALESCE(b.full_name, '')::text AS changed_by_name
FROM project_role_changes c
JOIN accounts_user u ON u.id = c.learner_id
LEFT JOIN accounts_user b ON b.id = c.changed_by
WHERE c.team_id = $1
ORDER BY c.id;

-- name: FirstAnswersOf :many
SELECT learner_id, body, given_at FROM project_first_answers WHERE team_id = $1;

-- name: GiveFirstAnswer :execrows
INSERT INTO project_first_answers (team_id, learner_id, body) VALUES (sqlc.arg(team_id), sqlc.arg(learner_id), sqlc.arg(body))
ON CONFLICT (team_id, learner_id) DO NOTHING;

-- name: RemoveTeamMember :exec
-- Removing a member removes their attempt, which removes their membership.
DELETE FROM activity_attempts WHERE id = (
    SELECT pm.attempt_id FROM project_team_members pm WHERE pm.team_id = sqlc.arg(team_id) AND pm.learner_id = sqlc.arg(learner_id));

-- name: RenameTeam :exec
UPDATE project_teams SET name = sqlc.arg(name), updated_at = now() WHERE id = sqlc.arg(id);

-- name: LearnerTeamID :one
SELECT m.team_id FROM project_team_members m JOIN project_teams t ON t.id = m.team_id
WHERE t.activity_id = sqlc.arg(activity_id) AND m.learner_id = sqlc.arg(learner_id);

-- name: LockTeam :one
SELECT * FROM project_teams WHERE id = $1 FOR UPDATE;

-- name: TeamByID :one
SELECT * FROM project_teams WHERE id = $1;

-- name: TeamMembers :many
SELECT m.learner_id, u.full_name::text AS name, m.attempt_id, m.responsibility, m.contribution, at.status AS attempt_status
FROM project_team_members m
JOIN accounts_user u ON u.id = m.learner_id
JOIN activity_attempts at ON at.id = m.attempt_id
WHERE m.team_id = $1
ORDER BY m.joined_at, u.full_name;

-- name: TeamHasSchool :one
-- Whether any member is active in a school, whose teachers then review the team's work.
SELECT EXISTS (
    SELECT 1 FROM project_team_members m JOIN institutions_institutionmembership lm ON lm.user_id = m.learner_id
    WHERE m.team_id = $1 AND lm.status = 'active')::bool;

-- name: SaveProposal :exec
UPDATE project_teams SET proposal_title = sqlc.arg(title), proposal_aim = sqlc.arg(aim), proposal_method = sqlc.arg(method),
    proposal_resources = sqlc.arg(resources), updated_at = now()
WHERE id = sqlc.arg(id);

-- name: SetTeamStatus :exec
-- Moves a team to its next stage, stamping when a proposal was sent or approved and when the final report was
-- handed in.
UPDATE project_teams SET status = sqlc.arg(status), updated_at = now(),
    proposal_submitted_at = CASE WHEN sqlc.arg(status)::text = 'proposal_submitted' THEN now() ELSE proposal_submitted_at END,
    proposal_approved_at = CASE WHEN sqlc.arg(status)::text = 'active' AND proposal_approved_at IS NULL
                                     AND proposal_submitted_at IS NOT NULL THEN now() ELSE proposal_approved_at END,
    final_submitted_at = CASE WHEN sqlc.arg(status)::text = 'final_submitted' THEN now() ELSE final_submitted_at END,
    final_submissions = final_submissions + CASE WHEN sqlc.arg(status)::text = 'final_submitted' THEN 1 ELSE 0 END
WHERE id = sqlc.arg(id);

-- name: SaveFinalReport :exec
UPDATE project_teams SET final_report = sqlc.arg(report), updated_at = now() WHERE id = sqlc.arg(id);

-- name: SaveContribution :exec
UPDATE project_team_members SET contribution = sqlc.arg(contribution)
WHERE team_id = sqlc.arg(team_id) AND learner_id = sqlc.arg(learner_id);

-- name: SetTeamAttempts :exec
-- Hands in (or returns) every member's attempt with the team's final report.
UPDATE activity_attempts SET status = sqlc.arg(status), saved_at = now(),
    submitted_at = CASE WHEN sqlc.arg(status)::text = 'submitted' THEN now() ELSE submitted_at END,
    submissions = submissions + CASE WHEN sqlc.arg(status)::text = 'submitted' THEN 1 ELSE 0 END
WHERE id IN (SELECT attempt_id FROM project_team_members WHERE team_id = sqlc.arg(team_id));

-- name: AllMembersAssessed :one
-- Whether nobody in the team is left to assess. A member of a group who gave nothing of their own, and whose teacher
-- recorded why, is not waited for: there is nothing to assess them on.
SELECT (NOT EXISTS (
    SELECT 1 FROM project_team_members m
    JOIN activity_attempts at ON at.id = m.attempt_id
    JOIN project_teams t ON t.id = m.team_id
    JOIN project_briefs b ON b.activity_id = t.activity_id
    WHERE m.team_id = $1 AND at.status <> 'assessed'
      AND NOT (b.grouping = 'group' AND m.contribution = '' AND at.reflection = ''
               AND EXISTS (SELECT 1 FROM project_defences d WHERE d.team_id = t.id AND d.learner_id = m.learner_id
                             AND d.submission = t.final_submissions AND d.mode = 'not_given'))))::bool;

-- name: ReopenTeam :exec
-- A finished team waits for its teacher again when a member who had given nothing of their own does so late.
UPDATE project_teams SET status = 'final_submitted', updated_at = now() WHERE id = $1 AND status = 'completed';

-- name: KeepMilestoneVersion :exec
-- The milestone as the team hands it in. It is handed in again only after its teacher asked for more.
INSERT INTO project_work_versions (team_id, milestone_id, version, body, handed_in_by)
SELECT sqlc.arg(team_id)::bigint, sqlc.arg(milestone_id)::bigint,
       1 + (SELECT count(*) FROM project_reviews r WHERE r.team_id = sqlc.arg(team_id)::bigint
              AND r.milestone_id = sqlc.arg(milestone_id)::bigint AND r.decision = 'needs_work'),
       sqlc.arg(body)::text, sqlc.arg(handed_in_by)::bigint;

-- name: KeepFinalVersion :exec
-- The final report as the team has just handed it in.
INSERT INTO project_work_versions (team_id, version, body, handed_in_by)
SELECT t.id, t.final_submissions, t.final_report, sqlc.arg(handed_in_by)::bigint FROM project_teams t WHERE t.id = sqlc.arg(team_id);

-- name: WorkVersionsOf :many
SELECT v.milestone_id, v.version, v.body, v.handed_in_at, COALESCE(u.full_name, '')::text AS handed_in_by_name
FROM project_work_versions v LEFT JOIN accounts_user u ON u.id = v.handed_in_by
WHERE v.team_id = $1
ORDER BY v.milestone_id, v.version;

-- name: TeamOfAttempt :one
SELECT team_id FROM project_team_members WHERE attempt_id = $1;

-- name: MilestoneWorkOf :many
SELECT w.milestone_id, w.status, w.evidence, w.saved_at, w.submitted_at, coalesce(u.full_name, '')::text AS saved_by_name
FROM project_milestone_work w LEFT JOIN accounts_user u ON u.id = w.saved_by
WHERE w.team_id = $1;

-- name: LockMilestoneWork :one
SELECT status, evidence FROM project_milestone_work WHERE team_id = sqlc.arg(team_id) AND milestone_id = sqlc.arg(milestone_id) FOR UPDATE;

-- name: SaveMilestoneWork :exec
INSERT INTO project_milestone_work (team_id, milestone_id, evidence, saved_by)
VALUES (sqlc.arg(team_id), sqlc.arg(milestone_id), sqlc.arg(evidence), sqlc.arg(saved_by))
ON CONFLICT (team_id, milestone_id) DO UPDATE SET evidence = EXCLUDED.evidence, saved_by = EXCLUDED.saved_by, saved_at = now();

-- name: SetMilestoneWorkStatus :exec
UPDATE project_milestone_work SET status = sqlc.arg(status),
    submitted_at = CASE WHEN sqlc.arg(status)::text = 'submitted' THEN now() ELSE submitted_at END
WHERE team_id = sqlc.arg(team_id) AND milestone_id = sqlc.arg(milestone_id);

-- name: AddJournalEntry :exec
INSERT INTO project_journal_entries (team_id, learner_id, body) VALUES (sqlc.arg(team_id), sqlc.arg(learner_id), sqlc.arg(body));

-- name: JournalOf :many
SELECT j.id, j.learner_id, u.full_name::text AS author, j.body, j.created_at
FROM project_journal_entries j JOIN accounts_user u ON u.id = j.learner_id
WHERE j.team_id = $1 ORDER BY j.created_at, j.id;

-- name: AddProjectReview :exec
INSERT INTO project_reviews (team_id, stage, milestone_id, decision, feedback, reviewer_id)
VALUES (sqlc.arg(team_id), sqlc.arg(stage), sqlc.narg(milestone_id), sqlc.arg(decision), sqlc.arg(feedback), sqlc.arg(reviewer_id));

-- name: ReviewsOf :many
SELECT r.stage, r.milestone_id, r.decision, r.feedback, r.reviewed_at, coalesce(u.full_name, '')::text AS reviewer
FROM project_reviews r LEFT JOIN accounts_user u ON u.id = r.reviewer_id
WHERE r.team_id = $1 ORDER BY r.reviewed_at, r.id;

-- name: AddReturnedAssessments :exec
-- A final report returned to the team is a 'returned' assessment of every member's attempt, with the team's feedback.
INSERT INTO activity_assessments (attempt_id, assessor_id, outcome, feedback)
SELECT m.attempt_id, sqlc.arg(assessor_id), 'returned', sqlc.arg(feedback)
FROM project_team_members m WHERE m.team_id = sqlc.arg(team_id);

-- name: MayReviewTeam :one
-- A team's work is for the teacher who created or set its project, while they teach at the school, and nobody else
-- (Edwin, 30 Dec 2026).
SELECT EXISTS (
    SELECT 1 FROM project_teams t
    JOIN learning_activities a ON a.id = t.activity_id
    WHERE t.id = sqlc.arg(id) AND (a.origin = 'maple' OR a.institution_id = ANY(sqlc.arg(schools)::bigint[]))
      AND EXISTS (SELECT 1 FROM project_team_members m
                  WHERE m.team_id = t.id AND marks_project_of(sqlc.arg(teacher)::bigint, a.id, m.learner_id)))::bool;

-- name: TeamsWaiting :many
-- Teams waiting for the teacher who created or set their project: a proposal to approve, milestones to review, or a final
-- report to assess, oldest first. A finished project waits for nobody: its milestones are closed.
SELECT t.id, t.name, t.status, a.id AS activity_id, a.title, a.due_at, cl.name::text AS class_name, s.name::text AS subject_name,
       coalesce((SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name) FROM project_team_members m
                 JOIN accounts_user u ON u.id = m.learner_id WHERE m.team_id = t.id), '')::text AS members,
       (SELECT count(*) FROM project_milestone_work w WHERE w.team_id = t.id AND w.status = 'submitted')::int AS milestones_waiting,
       (CASE t.status WHEN 'proposal_submitted' THEN t.proposal_submitted_at WHEN 'final_submitted' THEN t.final_submitted_at
             ELSE (SELECT min(w.submitted_at) FROM project_milestone_work w WHERE w.team_id = t.id AND w.status = 'submitted')
        END)::timestamptz AS waiting_since
FROM project_teams t
JOIN learning_activities a ON a.id = t.activity_id
JOIN curriculum_classlevel cl ON cl.id = a.class_level_id
JOIN curriculum_subject s ON s.id = a.subject_id
WHERE (t.status IN ('proposal_submitted', 'final_submitted')
       OR (t.status <> 'completed' AND EXISTS (SELECT 1 FROM project_milestone_work w WHERE w.team_id = t.id AND w.status = 'submitted')))
  AND (a.origin = 'maple' OR a.institution_id = ANY(sqlc.arg(schools)::bigint[]))
  AND EXISTS (SELECT 1 FROM project_team_members m
              WHERE m.team_id = t.id AND marks_project_of(sqlc.arg(teacher)::bigint, a.id, m.learner_id))
ORDER BY waiting_since, t.id
LIMIT 200;

-- name: TeamsOfActivity :many
SELECT t.id, t.name, t.status FROM project_teams t WHERE t.activity_id = $1 ORDER BY t.id;

-- name: GroupCandidates :many
-- The learners a teacher may put in a group for a school's project: active learners of the school in one of its
-- classes at the project's class level, with the group they are already in (0 for none).
SELECT DISTINCT u.id, u.full_name::text AS name,
       coalesce((SELECT m.team_id FROM project_team_members m JOIN project_teams t ON t.id = m.team_id
                 WHERE t.activity_id = sqlc.arg(activity_id) AND m.learner_id = u.id), 0)::bigint AS team_id
FROM accounts_user u
JOIN institutions_institutionmembership lm ON lm.user_id = u.id AND lm.status = 'active' AND lm.role = 'student'
    AND lm.institution_id = sqlc.arg(school_id)
JOIN classes_classenrollment e ON e.student_id = u.id AND e.status = 'active'
JOIN classes_class c ON c.id = e.enrolled_class_id AND c.institution_id = sqlc.arg(school_id)
    AND c.class_level_id = sqlc.arg(class_level_id)
ORDER BY name, u.id;

-- name: AttemptByID :one
SELECT * FROM activity_attempts WHERE id = $1;

-- name: SquadsGiven :one
-- How many study squads a project was given to.
SELECT count(*)::int FROM study_squad_projects WHERE activity_id = $1;

-- name: SquadsWithoutTeam :many
-- The study squads a project was given to that have no team on it yet.
SELECT k.squad_id, s.name, s.class_id::bigint AS class_id, k.given_by FROM study_squad_projects k JOIN study_squads s ON s.id = k.squad_id
WHERE k.activity_id = $1 AND k.team_id IS NULL AND s.ended_at IS NULL AND s.class_id IS NOT NULL
ORDER BY k.squad_id
FOR UPDATE OF k;

-- name: SquadLearners :many
-- A study squad's learners who are in its class today, with the responsibility their teacher gave them.
SELECT m.user_id::bigint AS learner_id, sm.role
FROM study_squad_standing_members m
JOIN study_squad_members sm ON sm.squad_id = m.squad_id AND sm.user_id = m.user_id
WHERE m.squad_id = $1 AND m.user_id IS NOT NULL
ORDER BY m.user_id;

-- name: SetSquadTeam :exec
UPDATE study_squad_projects SET team_id = sqlc.arg(team_id)::bigint
WHERE squad_id = sqlc.arg(squad_id) AND activity_id = sqlc.arg(activity_id);

-- name: LogSquadWork :exec
-- A line in the log of the study squad whose team this is; nothing for a team that is no squad's.
INSERT INTO study_squad_events (squad_id, actor_id, kind, reason)
SELECT k.squad_id, sqlc.narg(actor_id)::bigint, sqlc.arg(kind)::text, left(a.title, 300)
FROM study_squad_projects k JOIN learning_activities a ON a.id = k.activity_id
WHERE k.team_id = sqlc.arg(team_id)::bigint;

-- name: AddDefence :execrows
-- Keeps a member's defence of a hand-in; one that is in stands, and only a record that none was given gives way.
INSERT INTO project_defences (team_id, learner_id, submission, question, mode, answer, recorded_by)
VALUES (sqlc.arg(team_id), sqlc.arg(learner_id), sqlc.arg(submission), sqlc.arg(question), sqlc.arg(mode), sqlc.arg(answer),
    sqlc.narg(recorded_by))
ON CONFLICT (team_id, learner_id, submission) DO UPDATE SET question = EXCLUDED.question, mode = EXCLUDED.mode,
    answer = EXCLUDED.answer, recorded_by = EXCLUDED.recorded_by, created_at = now()
WHERE project_defences.mode = 'not_given';

-- name: DefencesOf :many
-- A member's defences, the latest hand-in's first, with who heard a spoken one.
SELECT d.submission, d.question, d.mode, d.answer, d.created_at, COALESCE(u.full_name, '')::text AS recorded_by_name
FROM project_defences d
LEFT JOIN accounts_user u ON u.id = d.recorded_by
WHERE d.team_id = sqlc.arg(team_id) AND d.learner_id = sqlc.arg(learner_id)
ORDER BY d.submission DESC;

-- name: ProjectMarkers :many
-- Who marks a learner's work on a project: whoever created or set it, else the learner's own teachers of its subject.
SELECT u.id FROM accounts_user u
WHERE u.id IN (SELECT a.created_by FROM learning_activities a WHERE a.id = sqlc.arg(activity_id)
               UNION SELECT p.set_by FROM project_settings p WHERE p.activity_id = sqlc.arg(activity_id)
               UNION SELECT c.teacher_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
                     WHERE e.student_id = sqlc.arg(learner_id) AND e.status = 'active'
               UNION SELECT t.teacher_id FROM classes_classenrollment e JOIN scheduling_timetableslot t ON t.assigned_class_id = e.enrolled_class_id
                     WHERE e.student_id = sqlc.arg(learner_id) AND e.status = 'active' AND t.is_active)
  AND marks_project_of(u.id, sqlc.arg(activity_id), sqlc.arg(learner_id))
ORDER BY u.id;

-- name: ProjectToSet :one
-- A published project Maple wrote and the class to set it for, where the class is one the teacher teaches its subject.
SELECT c.id, c.title, c.institution_id FROM classes_class c
JOIN learning_activities a ON a.id = sqlc.arg(activity_id)
WHERE c.id = sqlc.arg(class_id) AND c.class_level_id = a.class_level_id AND c.institution_id = ANY(sqlc.arg(schools)::bigint[])
  AND teaches_class_subject(sqlc.arg(teacher)::bigint, c.id, a.subject_id);

-- name: SetProject :one
-- Sets a Maple project for a class. The teacher who set it first keeps it while they work at the school; no row is another
-- teacher's.
INSERT INTO project_settings AS p (activity_id, class_id, set_by) VALUES (sqlc.arg(activity_id), sqlc.arg(class_id), sqlc.arg(set_by))
ON CONFLICT (activity_id, class_id) DO UPDATE SET set_by = EXCLUDED.set_by,
    set_at = CASE WHEN p.set_by = EXCLUDED.set_by THEN p.set_at ELSE now() END
WHERE p.set_by = EXCLUDED.set_by OR NOT works_at(p.set_by, (SELECT c.institution_id FROM classes_class c WHERE c.id = p.class_id))
RETURNING p.set_at;
