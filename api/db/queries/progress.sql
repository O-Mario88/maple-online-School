-- A learner's progress and portfolio (internal/subjects, docs/curriculum-cbc.md phase 7c; specification §36, §50–52).
-- Read-only and always one learner's own: everything is worked out from what earlier phases record. Who may see an
-- activity or exercise follows the Subject Library's rule (published, or archived once the learner started it;
-- Maple's or one of their schools'); which catalogue items they may see is the library's to decide.

-- name: ProgressPlacements :many
-- The catalogue items on the topics, found as the topic workspace finds them: an item a reviewer mapped to the
-- topic, or one the catalogue files under it that no reviewer has mapped anywhere; never a misclassified or
-- archived one.
SELECT m.topic_id::bigint AS topic_id, m.content_item_id::text AS item_id
FROM resource_curriculum_mappings m
LEFT JOIN resource_alignments a ON a.content_item_id = m.content_item_id
WHERE m.topic_id = ANY(sqlc.arg(topic_ids)::bigint[]) AND m.content_item_id IS NOT NULL
  AND COALESCE(a.status, 'unverified') NOT IN ('misclassified', 'archived')
UNION
SELECT i.topic_id::bigint, i.id::text
FROM resources_contentitem i
LEFT JOIN resource_alignments a ON a.content_item_id = i.id
WHERE i.topic_id = ANY(sqlc.arg(topic_ids)::bigint[])
  AND NOT EXISTS (SELECT 1 FROM resource_curriculum_mappings m WHERE m.content_item_id = i.id)
  AND COALESCE(a.status, 'unverified') NOT IN ('misclassified', 'archived');

-- name: ProgressOpened :many
-- Which of the items the learner has opened in the reader or player.
SELECT DISTINCT content_item_id::text AS item_id FROM resources_contentengagement
WHERE student_id = sqlc.arg(learner_id) AND content_item_id::text = ANY(sqlc.arg(item_ids)::text[]);

-- name: ProgressActivities :many
-- The Activities of Integration, projects and practicals of the learner's classes and subjects that they may see
-- (pairs of class level and subject), each with its topics, the generic skills it builds and the learner's attempt.
SELECT a.id, a.kind, a.title, a.class_level_id, a.subject_id, a.due_at,
       COALESCE((SELECT array_agg(t.topic_id ORDER BY t.topic_id) FROM learning_activity_topics t WHERE t.activity_id = a.id), '{}')::bigint[] AS topic_ids,
       COALESCE((SELECT array_agg(e.element_id ORDER BY e.element_id) FROM learning_activity_elements e
                 JOIN curriculum_framework_elements f ON f.id = e.element_id AND f.kind = 'generic_skill'
                 WHERE e.activity_id = a.id), '{}')::bigint[] AS skill_ids,
       COALESCE(at.id, 0)::bigint AS attempt_id, COALESCE(at.status, '')::text AS attempt_status, at.submitted_at,
       COALESCE(at.reflection, '')::text AS reflection
FROM learning_activities a
JOIN (SELECT unnest(sqlc.arg(level_ids)::bigint[]) AS level_id, unnest(sqlc.arg(subject_ids)::bigint[]) AS subject_id) p
  ON p.level_id = a.class_level_id AND p.subject_id = a.subject_id
LEFT JOIN activity_attempts at ON at.activity_id = a.id AND at.learner_id = sqlc.arg(learner_id)
WHERE a.kind IN ('integration', 'project', 'practical')
  -- A follow-up task is reported with the work it follows, never among the class's activities.
  AND NOT a.follow_up_only AND learning_activity_reaches(a.id, sqlc.arg(learner_id))
  AND (a.status = 'published' OR (a.status = 'archived' AND at.id IS NOT NULL))
  AND (a.origin = 'maple' OR a.institution_id = ANY(sqlc.arg(schools)::bigint[]))
ORDER BY a.id;

-- name: ProgressAssessments :many
-- The latest assessment of each attempt, with who made it and how many of its criteria were assessed at each level.
SELECT DISTINCT ON (x.attempt_id) x.id, x.attempt_id, x.outcome, x.feedback, x.assessed_at,
       COALESCE(u.full_name, '')::text AS assessor,
       (SELECT count(*) FROM activity_assessment_criteria c WHERE c.assessment_id = x.id AND c.level = 'demonstrating')::int AS demonstrating,
       (SELECT count(*) FROM activity_assessment_criteria c WHERE c.assessment_id = x.id AND c.level = 'developing')::int AS developing,
       (SELECT count(*) FROM activity_assessment_criteria c WHERE c.assessment_id = x.id AND c.level = 'further_practice')::int AS further_practice
FROM activity_assessments x
LEFT JOIN accounts_user u ON u.id = x.assessor_id
WHERE x.attempt_id = ANY(sqlc.arg(attempt_ids)::bigint[])
ORDER BY x.attempt_id, x.assessed_at DESC, x.id DESC;

-- name: ProgressVerifications :many
-- How a teacher saw each practical carried out.
SELECT v.attempt_id, v.method, v.verified_at, COALESCE(u.full_name, '')::text AS verifier
FROM practical_verifications v
LEFT JOIN accounts_user u ON u.id = v.verified_by
WHERE v.attempt_id = ANY(sqlc.arg(attempt_ids)::bigint[]);

-- name: ProgressTeams :many
-- The learner's project teams: the proposal, how many of the project's milestones were accepted, the final report
-- and the learner's own contribution.
SELECT t.id, t.activity_id, t.name, t.status, t.proposal_title, t.proposal_approved_at, t.final_submitted_at,
       m.contribution,
       (SELECT count(*) FROM project_milestones pm WHERE pm.activity_id = t.activity_id)::int AS milestones,
       (SELECT count(*) FROM project_milestone_work w WHERE w.team_id = t.id AND w.status = 'accepted')::int AS accepted
FROM project_team_members m
JOIN project_teams t ON t.id = m.team_id
WHERE m.learner_id = sqlc.arg(learner_id);

-- name: ProgressProjectReviews :many
-- A teacher's feedback on the learner's teams' proposals, milestones and final reports, newest first.
SELECT r.id, t.activity_id, r.stage, r.decision, r.feedback, r.reviewed_at, COALESCE(u.full_name, '')::text AS reviewer
FROM project_reviews r
JOIN project_teams t ON t.id = r.team_id
JOIN project_team_members m ON m.team_id = t.id AND m.learner_id = sqlc.arg(learner_id)
LEFT JOIN accounts_user u ON u.id = r.reviewer_id
WHERE r.feedback <> ''
ORDER BY r.reviewed_at DESC, r.id DESC
LIMIT 20;

-- name: ProgressExercises :many
-- The exercises of the learner's classes and subjects that they may see, with how often they tried each, their best
-- checked try as a percentage (-1 until a try is checked) and when they last tried it.
SELECT e.id, e.title, e.class_level_id, e.subject_id, e.topic_id, e.outcome_id, e.difficulty, (e.status = 'published')::boolean AS published,
       (SELECT count(*) FROM exercise_questions q WHERE q.exercise_id = e.id)::int AS questions,
       (SELECT count(*) FROM exercise_attempts x WHERE x.exercise_id = e.id AND x.learner_id = sqlc.arg(learner_id))::int AS attempts,
       COALESCE((SELECT max(round(x.score * 100.0 / NULLIF(x.max_score, 0))) FROM exercise_attempts x
                 WHERE x.exercise_id = e.id AND x.learner_id = sqlc.arg(learner_id) AND x.checked), -1)::int AS best,
       (SELECT max(x.submitted_at) FROM exercise_attempts x WHERE x.exercise_id = e.id AND x.learner_id = sqlc.arg(learner_id))::timestamptz AS tried_at
FROM exercises e
JOIN (SELECT unnest(sqlc.arg(level_ids)::bigint[]) AS level_id, unnest(sqlc.arg(subject_ids)::bigint[]) AS subject_id) p
  ON p.level_id = e.class_level_id AND p.subject_id = e.subject_id
WHERE (e.status = 'published' OR (e.status = 'archived' AND EXISTS (
          SELECT 1 FROM exercise_attempts x WHERE x.exercise_id = e.id AND x.learner_id = sqlc.arg(learner_id))))
  AND (e.origin = 'maple' OR e.institution_id = ANY(sqlc.arg(schools)::bigint[]))
ORDER BY e.topic_id, array_position(ARRAY['foundation', 'standard', 'advanced'], e.difficulty), e.id;

-- name: ExerciseOutcomeBests :many
-- For exercises whose questions practise outcomes of their own: each outcome they practise, and a learner's best checked
-- try on its questions as a percentage (-1 until one is checked). A learner who never tried one has one row for each
-- outcome all the same; an exercise on a single outcome has none, and reads by its own.
SELECT p.exercise_id::bigint AS exercise_id, l.id::bigint AS learner_id, p.outcome_id::bigint AS outcome_id,
       COALESCE((SELECT max(round(o.marks * 100.0 / o.max_marks)) FROM exercise_attempts x
                 JOIN exercise_attempt_outcomes o ON o.attempt_id = x.id AND o.outcome_id = p.outcome_id
                 WHERE x.exercise_id = p.exercise_id AND x.learner_id = l.id AND x.checked), -1)::int AS best
FROM (SELECT DISTINCT q.exercise_id, COALESCE(q.outcome_id, e.outcome_id) AS outcome_id
      FROM exercise_questions q JOIN exercises e ON e.id = q.exercise_id
      WHERE e.id = ANY(sqlc.arg(exercise_ids)::bigint[])
        AND EXISTS (SELECT 1 FROM exercise_questions own WHERE own.exercise_id = e.id AND own.outcome_id IS NOT NULL)) p
CROSS JOIN unnest(sqlc.arg(learner_ids)::bigint[]) AS l(id)
WHERE p.outcome_id IS NOT NULL
ORDER BY 1, 2, 3;

-- name: ProgressEvidence :many
-- The learner's competency evidence, newest first: the outcome and its topic, the level a teacher assessed, the
-- activity it came from (through the assessment it was recorded with), or the assignment (through the hand-in), and who
-- assessed it.
SELECT ev.id, ev.competency_id, tc.topic_id, COALESCE(tc.code, '')::text AS code, tc.description, ev.level,
       ev.source_kind, ev.recorded_at, COALESCE(u.full_name, '')::text AS assessor,
       COALESCE(a.id, w.id, 0)::bigint AS activity_id, COALESCE(a.title, w.title, '')::text AS activity_title
FROM competency_evidence ev
JOIN curriculum_topiccompetency tc ON tc.id = ev.competency_id
LEFT JOIN activity_assessments x ON x.id = ev.source_id AND ev.source_kind <> 'assignment'
LEFT JOIN activity_attempts at ON at.id = x.attempt_id
LEFT JOIN learning_activities a ON a.id = at.activity_id
LEFT JOIN assessments_submission sub ON sub.id = ev.source_id AND ev.source_kind = 'assignment'
LEFT JOIN assessments_assessment w ON w.id = sub.assessment_id
LEFT JOIN accounts_user u ON u.id = ev.verified_by
WHERE ev.learner_id = sqlc.arg(learner_id) AND ev.superseded_at IS NULL
ORDER BY ev.recorded_at DESC, ev.id DESC;

-- name: TopicsStarted :many
-- Which of the topics the learner has handed in an assignment or an activity on, or tried an exercise on.
SELECT t.id FROM curriculum_topic t
WHERE t.id = ANY(sqlc.arg(topic_ids)::bigint[])
  AND (EXISTS (SELECT 1 FROM assessments_submission s JOIN assessments_assessment a ON a.id = s.assessment_id
               WHERE a.topic_id = t.id AND s.student_id = sqlc.arg(learner_id) AND s.submitted_at IS NOT NULL)
       OR EXISTS (SELECT 1 FROM activity_attempts at JOIN learning_activity_topics lt ON lt.activity_id = at.activity_id
                  WHERE lt.topic_id = t.id AND at.learner_id = sqlc.arg(learner_id) AND at.submitted_at IS NOT NULL)
       OR EXISTS (SELECT 1 FROM exercise_attempts x JOIN exercises e ON e.id = x.exercise_id
                  WHERE e.topic_id = t.id AND x.learner_id = sqlc.arg(learner_id)));

-- name: ProgressMarkedTopics :many
-- The learner's latest marked assignment on each topic that speaks for the topic alone: its rubric named no outcome, and
-- no teacher has assessed an outcome of the topic since.
SELECT m.topic_id::bigint AS topic_id, m.percent::float8 AS percent
FROM (SELECT DISTINCT ON (a.topic_id) a.topic_id, g.score * 100 / a.max_score AS percent, g.graded_at
      FROM grading_graderecord g
      JOIN assessments_submission s ON s.id = g.submission_id
      JOIN assessments_assessment a ON a.id = s.assessment_id
      WHERE s.student_id = sqlc.arg(learner_id) AND a.topic_id IS NOT NULL AND a.max_score > 0
      ORDER BY a.topic_id, g.graded_at DESC, g.id DESC) m
WHERE NOT EXISTS (SELECT 1 FROM competency_evidence e JOIN curriculum_topiccompetency o ON o.id = e.competency_id
                  WHERE e.learner_id = sqlc.arg(learner_id) AND o.topic_id = m.topic_id AND e.superseded_at IS NULL
                    AND e.recorded_at >= m.graded_at)
ORDER BY m.topic_id;

-- name: ProgressSkills :many
-- Generic skills by id, in the framework's order.
SELECT id, code, name, summary
FROM curriculum_framework_elements
WHERE id = ANY(sqlc.arg(ids)::bigint[]) AND kind = 'generic_skill'
ORDER BY position, id;

-- name: ProgressVersion :one
-- The curriculum version a class level's activities and exercises are written on (as ActivityClassFit picks it: the
-- active one, else the newest approved), so the outcomes progress reads are the ones teachers assess.
SELECT cv.id, COALESCE(NULLIF(cv.short_name, ''), cv.display_name, '')::text AS curriculum_name
FROM curriculum_classlevel cl
JOIN curriculum_curriculumversion cv ON cv.education_level_id = cl.level_id AND cv.status IN ('approved', 'active')
WHERE cl.id = sqlc.arg(class_level_id)
ORDER BY (cv.status = 'active') DESC, cv.id DESC
LIMIT 1;

-- name: ProgressTopicsToCome :many
-- The subject's topics that belong to a term of the curriculum's year which has not begun, by the ministry's calendar.
-- A topic the curriculum gives no term is never one: it is due all year.
SELECT tp.id
FROM curriculum_topic tp
JOIN curriculum_classlevel cl ON cl.id = tp.class_level_id
WHERE tp.class_level_id = sqlc.arg(class_level_id) AND tp.subject_id = sqlc.arg(subject_id)
  AND tp.term > (SELECT ct.number FROM curriculum_terms ct
                 JOIN curriculum_educationlevel el ON el.id = cl.level_id AND el.track_id = ct.track_id
                 WHERE (ct.level_id IS NULL OR ct.level_id = cl.level_id) AND ct.starts_on <= sqlc.arg(today)::date
                 ORDER BY ct.starts_on DESC, ct.level_id NULLS LAST LIMIT 1)
ORDER BY tp.id;

-- name: ProgressTransferred :many
-- The outcomes the learner has shown on their own in an unfamiliar follow-up task, as the analytics last worked them
-- out from the assessed work.
SELECT competency_id FROM learner_independence_outcomes
WHERE learner_id = sqlc.arg(learner_id) AND COALESCE((measures #>> '{transfer,numerator}')::int, 0) > 0;
