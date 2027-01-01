-- Activities of Integration and their rubrics (migration 00053, docs/curriculum-cbc.md phase 5a). Go owns every write.
--
-- Who sees what: a learner sees published activities of a class and subject of theirs that are Maple's or one of
-- their schools'. A school's activity belongs to its teaching staff; a Maple activity to Maple's platform admins. A
-- teacher assesses an attempt when the learner is active in one of the teacher's schools (and, for a school's
-- activity, in that school).

-- name: TeachingSchoolIDs :many
SELECT DISTINCT institution_id FROM institutions_institutionmembership
WHERE user_id = $1 AND status = 'active' AND role = ANY(sqlc.arg(roles)::text[]);

-- name: LearnerSchoolIDs :many
SELECT DISTINCT institution_id FROM institutions_institutionmembership WHERE user_id = $1 AND status = 'active';

-- name: ActivityClassFit :one
-- The class's curriculum version (the active one of its level, else the newest approved; 0 without one) and whether
-- the class offers the subject.
SELECT coalesce((
    SELECT cv.id FROM curriculum_curriculumversion cv
    WHERE cv.education_level_id = cl.level_id AND cv.status IN ('approved', 'active')
    ORDER BY (cv.status = 'active') DESC, cv.id DESC LIMIT 1), 0)::bigint AS version_id,
    EXISTS (SELECT 1 FROM curriculum_subjectcombination sc
            WHERE sc.class_level_id = cl.id AND sc.subject_id = sqlc.arg(subject_id))::bool AS offers
FROM curriculum_classlevel cl WHERE cl.id = sqlc.arg(class_level_id);

-- name: CountActivityTopicsFit :one
SELECT count(*)::bigint FROM curriculum_topic
WHERE id = ANY(sqlc.arg(ids)::bigint[]) AND class_level_id = sqlc.arg(class_level_id) AND subject_id = sqlc.arg(subject_id)
  AND curriculum_topic_in_use(id);

-- name: CountActivityCompetenciesFit :one
SELECT count(*)::bigint FROM curriculum_topiccompetency
WHERE id = ANY(sqlc.arg(ids)::bigint[]) AND topic_id = ANY(sqlc.arg(topic_ids)::bigint[]) AND curriculum_outcome_in_use(id);

-- name: CountActivityElementsFit :one
-- Generic skills and cross-cutting issues of the version; values are never assessed.
SELECT count(*)::bigint FROM curriculum_framework_elements
WHERE id = ANY(sqlc.arg(ids)::bigint[]) AND version_id = sqlc.arg(version_id) AND kind IN ('generic_skill', 'cross_cutting_issue');

-- name: ActivityTermFits :one
SELECT EXISTS (SELECT 1 FROM scheduling_academicterm WHERE id = sqlc.arg(term_id) AND institution_id = sqlc.arg(institution_id))::bool;

-- name: ActivityConstructFit :one
-- Whether the class's curriculum assesses the subject by constructs (Advanced Secondary, migration 00075), how many
-- constructs the activity's topics belong to (migration 00080) and whether the chosen construct is one of them.
SELECT EXISTS (SELECT 1 FROM curriculum_subject_assessments a
               WHERE a.version_id = sqlc.arg(version_id) AND a.subject_id = sqlc.arg(subject_id))::bool AS by_constructs,
       (SELECT count(DISTINCT l.construct_id) FROM curriculum_topic_constructs l
        WHERE l.topic_id = ANY(sqlc.arg(topic_ids)::bigint[]))::int AS topic_constructs,
       EXISTS (SELECT 1 FROM curriculum_topic_constructs l
               WHERE l.topic_id = ANY(sqlc.arg(topic_ids)::bigint[]) AND l.construct_id = sqlc.narg(construct_id))::bool AS construct_fits;

-- name: CreateRubric :one
INSERT INTO assessment_rubrics (title, objective, origin, institution_id, created_by, score_grid, bases)
VALUES (sqlc.arg(title), sqlc.arg(objective), sqlc.arg(origin), sqlc.narg(institution_id), sqlc.arg(created_by), sqlc.narg(score_grid),
        sqlc.narg(bases))
RETURNING id;

-- name: UpdateRubric :exec
UPDATE assessment_rubrics SET title = sqlc.arg(title), objective = sqlc.arg(objective), score_grid = sqlc.narg(score_grid),
    bases = sqlc.narg(bases)
WHERE id = sqlc.arg(id);

-- name: DeleteRubricCriteria :exec
DELETE FROM assessment_rubric_criteria WHERE rubric_id = $1;

-- name: AddRubricCriterion :exec
INSERT INTO assessment_rubric_criteria (rubric_id, position, name, competency_id, evidence, descriptor_further_practice,
    descriptor_developing, descriptor_demonstrating, max_marks, second_part, part, aspect)
VALUES (sqlc.arg(rubric_id), sqlc.arg(position), sqlc.arg(name), sqlc.narg(competency_id), sqlc.arg(evidence),
    sqlc.arg(further_practice), sqlc.arg(developing), sqlc.arg(demonstrating), sqlc.narg(max_marks), sqlc.arg(second_part), sqlc.arg(part), sqlc.arg(aspect));

-- name: RubricCriteria :many
SELECT c.id, c.position, c.name, c.competency_id, coalesce(tc.description, '')::text AS competency, c.evidence,
       c.descriptor_further_practice, c.descriptor_developing, c.descriptor_demonstrating, c.max_marks, c.second_part, c.part, c.aspect
FROM assessment_rubric_criteria c LEFT JOIN curriculum_topiccompetency tc ON tc.id = c.competency_id
WHERE c.rubric_id = $1 ORDER BY c.position;

-- name: CreateActivity :one
INSERT INTO learning_activities (kind, title, framing, curriculum_version_id, class_level_id, subject_id, term_id, scenario,
    supporting_info, tasks, expected_output, materials, minutes, evidence_kinds, teacher_notes, rubric_id, origin,
    institution_id, allow_revision, due_at, status, published_at, created_by, construct_id, second_part_prompt, second_part_notes, follow_up_only,
    situation_table, hero_picture, second_part_detail, learning_goals, discussion, guidance_draft)
VALUES (sqlc.arg(kind), sqlc.arg(title), sqlc.arg(framing), sqlc.arg(version_id), sqlc.arg(class_level_id), sqlc.arg(subject_id),
    sqlc.narg(term_id), sqlc.arg(scenario), sqlc.arg(supporting_info), sqlc.arg(tasks), sqlc.arg(expected_output),
    sqlc.arg(materials), sqlc.narg(minutes), sqlc.arg(evidence_kinds), sqlc.arg(teacher_notes), sqlc.arg(rubric_id),
    sqlc.arg(origin), sqlc.narg(institution_id), sqlc.arg(allow_revision), sqlc.narg(due_at), sqlc.arg(status),
    CASE WHEN sqlc.arg(status)::text = 'published' THEN now() END, sqlc.arg(created_by), sqlc.narg(construct_id),
    sqlc.arg(second_part_prompt), sqlc.arg(second_part_notes), sqlc.arg(follow_up_only),
    sqlc.narg(situation_table), sqlc.arg(hero_picture), sqlc.narg(second_part_detail), sqlc.arg(learning_goals),
    coalesce(NULLIF(sqlc.arg(discussion)::text, ''), 'after_hand_in'), sqlc.narg(guidance_draft))
RETURNING id;

-- name: UpdateActivity :exec
UPDATE learning_activities SET title = sqlc.arg(title), framing = sqlc.arg(framing), curriculum_version_id = sqlc.arg(version_id),
    class_level_id = sqlc.arg(class_level_id), subject_id = sqlc.arg(subject_id), term_id = sqlc.narg(term_id),
    scenario = sqlc.arg(scenario), supporting_info = sqlc.arg(supporting_info), tasks = sqlc.arg(tasks),
    expected_output = sqlc.arg(expected_output), materials = sqlc.arg(materials), minutes = sqlc.narg(minutes),
    evidence_kinds = sqlc.arg(evidence_kinds), teacher_notes = sqlc.arg(teacher_notes), allow_revision = sqlc.arg(allow_revision),
    due_at = sqlc.narg(due_at), status = sqlc.arg(status), construct_id = sqlc.narg(construct_id),
    second_part_prompt = sqlc.arg(second_part_prompt), second_part_notes = sqlc.arg(second_part_notes),
    situation_table = sqlc.narg(situation_table), hero_picture = sqlc.arg(hero_picture),
    second_part_detail = sqlc.narg(second_part_detail), learning_goals = sqlc.arg(learning_goals),
    discussion = coalesce(NULLIF(sqlc.arg(discussion)::text, ''), discussion),
    guidance_draft = coalesce(sqlc.narg(guidance_draft), guidance_draft),
    published_at = CASE WHEN sqlc.arg(status)::text = 'published' THEN coalesce(published_at, now()) END, updated_at = now()
WHERE id = sqlc.arg(id);

-- name: AudienceFits :one
-- Whether a class is the school's own at the activity's level (and on its subject, where the class has one), and how
-- many of the chosen squads and learners are the class's today.
SELECT EXISTS (SELECT 1 FROM classes_class c LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
               WHERE c.id = sqlc.arg(class_id) AND c.institution_id = sqlc.arg(school)::bigint AND c.class_level_id = sqlc.arg(class_level_id)
                 AND (o.id IS NULL OR o.subject_id = sqlc.arg(subject_id)))::bool AS class,
       (SELECT count(*) FROM study_squads s WHERE s.id = ANY(sqlc.arg(squad_ids)::bigint[]) AND s.class_id = sqlc.arg(class_id)
           AND s.ended_at IS NULL)::int AS squads,
       (SELECT count(*) FROM classes_classenrollment e WHERE e.student_id = ANY(sqlc.arg(learner_ids)::bigint[])
           AND e.enrolled_class_id = sqlc.arg(class_id) AND e.status = 'active')::int AS learners;

-- name: SaveActivitySettings :exec
UPDATE learning_activities SET purpose = sqlc.arg(purpose), difficulty = sqlc.arg(difficulty), participation = sqlc.arg(participation),
    opens_at = sqlc.narg(opens_at), audience = sqlc.arg(audience), audience_class_id = sqlc.narg(class_id)
WHERE id = sqlc.arg(id);

-- name: SetActivitySquads :exec
WITH gone AS (DELETE FROM learning_activity_squads WHERE activity_id = sqlc.arg(activity_id) AND NOT squad_id = ANY(sqlc.arg(ids)::bigint[]))
INSERT INTO learning_activity_squads (activity_id, squad_id) SELECT sqlc.arg(activity_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: SetActivityLearners :exec
WITH gone AS (DELETE FROM learning_activity_learners WHERE activity_id = sqlc.arg(activity_id) AND NOT learner_id = ANY(sqlc.arg(ids)::bigint[]))
INSERT INTO learning_activity_learners (activity_id, learner_id) SELECT sqlc.arg(activity_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: SaveTeacherGuide :exec
UPDATE learning_activities SET teacher_guide = sqlc.arg(guide) WHERE id = sqlc.arg(id);

-- name: SaveTaskDetails :exec
UPDATE learning_activities SET task_details = sqlc.arg(details) WHERE id = sqlc.arg(id);

-- name: SaveActivityForm :exec
UPDATE learning_activities SET form = sqlc.narg(form), format = coalesce(sqlc.narg(format), format) WHERE id = sqlc.arg(id);

-- name: TaskResources :many
-- Library items a task may carry: published, still in the library, and open to the learners of the activity's school
-- (or to everyone, for Maple's own). A teacher's guide is never one.
SELECT i.id::text AS id, i.title::text AS title, i.content_type::text AS content_type
FROM resources_contentitem i
WHERE i.id::text = ANY(sqlc.arg(ids)::text[]) AND i.publication_status = 'published' AND i.archived_at IS NULL
  AND i.content_type <> 'teacher_guide'
  AND (i.visibility_scope = 'global' OR (i.visibility_scope = 'institution' AND i.owner_institution_id = sqlc.narg(school)));

-- name: SetActivityStatus :exec
UPDATE learning_activities SET status = sqlc.arg(status), updated_at = now(),
    published_at = CASE WHEN sqlc.arg(status)::text = 'draft' THEN NULL ELSE coalesce(published_at, now()) END
WHERE id = sqlc.arg(id);

-- name: ClearActivityTopics :exec
DELETE FROM learning_activity_topics WHERE activity_id = $1;

-- name: ClearActivityCompetencies :exec
DELETE FROM learning_activity_competencies WHERE activity_id = $1;

-- name: ClearActivityElements :exec
DELETE FROM learning_activity_elements WHERE activity_id = $1;

-- name: AddActivityTopics :exec
INSERT INTO learning_activity_topics (activity_id, topic_id) SELECT sqlc.arg(activity_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: AddActivityCompetencies :exec
INSERT INTO learning_activity_competencies (activity_id, competency_id) SELECT sqlc.arg(activity_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: AddActivityElements :exec
INSERT INTO learning_activity_elements (activity_id, element_id) SELECT sqlc.arg(activity_id), unnest(sqlc.arg(ids)::bigint[]) ON CONFLICT DO NOTHING;

-- name: LockActivity :one
SELECT a.kind, a.status, a.origin, a.institution_id, a.rubric_id, a.follow_up_only, cardinality(a.tasks)::int AS tasks,
       EXISTS (SELECT 1 FROM activity_attempts at WHERE at.activity_id = a.id)::bool AS started
FROM learning_activities a WHERE a.id = $1 FOR UPDATE;

-- name: ActivityByID :one
SELECT a.id, a.kind, a.title, a.framing, a.curriculum_version_id, a.class_level_id, cl.name::text AS class_name, a.subject_id,
       s.name::text AS subject_name, a.term_id, coalesce(tm.name, '')::text AS term_name, a.scenario, a.supporting_info, a.tasks,
       a.expected_output, a.materials, a.minutes, a.evidence_kinds, a.teacher_notes, a.origin, a.institution_id,
       coalesce(i.name, '')::text AS school_name, a.allow_revision, a.due_at, a.status, a.created_at, a.updated_at, a.published_at,
       coalesce(u.full_name, '')::text AS author_name,
       r.id AS rubric_id, r.title AS rubric_title, r.objective AS rubric_objective, r.origin AS rubric_origin,
       r.moderation_status AS rubric_moderation, r.score_grid AS rubric_score_grid, r.bases AS rubric_bases,
       learning_activity_outcomes_verified(a.id)::boolean AS outcomes_verified,
       a.construct_id, coalesce(k.number, 0)::int AS construct_number, coalesce(k.name, '')::text AS construct_name,
       a.second_part_prompt, a.second_part_notes, a.follow_up_only, a.situation_table, a.hero_picture, a.second_part_detail,
       a.learning_goals, a.discussion, a.guidance_draft, a.purpose, a.difficulty, a.participation, a.opens_at, a.audience,
       a.audience_class_id, a.teacher_guide, a.task_details, a.form, a.format,
       coalesce((SELECT array_agg(r.squad_id ORDER BY r.squad_id) FROM learning_activity_squads r WHERE r.activity_id = a.id), '{}')::bigint[] AS audience_squads,
       coalesce((SELECT array_agg(r.learner_id ORDER BY r.learner_id) FROM learning_activity_learners r WHERE r.activity_id = a.id), '{}')::bigint[] AS audience_learners
FROM learning_activities a
LEFT JOIN curriculum_assessment_constructs k ON k.id = a.construct_id
JOIN curriculum_classlevel cl ON cl.id = a.class_level_id
JOIN curriculum_subject s ON s.id = a.subject_id
JOIN assessment_rubrics r ON r.id = a.rubric_id
LEFT JOIN scheduling_academicterm tm ON tm.id = a.term_id
LEFT JOIN institutions_institution i ON i.id = a.institution_id
LEFT JOIN accounts_user u ON u.id = a.created_by
WHERE a.id = $1;

-- name: ActivityTopicsOf :many
SELECT t.id, t.name::text AS name FROM learning_activity_topics lt JOIN curriculum_topic t ON t.id = lt.topic_id
WHERE lt.activity_id = $1 ORDER BY t."order", t.id;

-- name: ActivityIDsOnTopic :many
SELECT activity_id FROM learning_activity_topics WHERE topic_id = $1;

-- name: ActivityCompetenciesOf :many
SELECT tc.id, tc.description::text AS description, tc.topic_id FROM learning_activity_competencies lc
JOIN curriculum_topiccompetency tc ON tc.id = lc.competency_id WHERE lc.activity_id = $1 ORDER BY tc.topic_id, tc.id;

-- name: ActivityElementsOf :many
SELECT e.id, e.kind, e.code, e.name FROM learning_activity_elements le JOIN curriculum_framework_elements e ON e.id = le.element_id
WHERE le.activity_id = $1 ORDER BY e.kind, e.position;

-- name: StaffActivities :many
-- A school's activities and projects for its teaching staff, Maple's for platform admins, newest first, with how
-- much waits for a teacher: an activity's handed-in attempts; a project's teams with a proposal, milestones or a final
-- report waiting.
SELECT a.id, a.kind, a.title, a.status, a.origin, cl.name::text AS class_name, s.name::text AS subject_name,
       coalesce(i.name, '')::text AS school_name, a.updated_at, a.follow_up_only,
       -- What it is marked out of, or -1 where no criterion carries marks.
       coalesce((SELECT sum(c.max_marks) FROM assessment_rubric_criteria c WHERE c.rubric_id = a.rubric_id), -1)::int AS total_marks,
       (CASE a.kind WHEN 'project' THEN
            (SELECT count(*) FROM project_teams t WHERE t.activity_id = a.id
               AND (t.status IN ('proposal_submitted', 'final_submitted')
                    OR (t.status <> 'completed' AND EXISTS (SELECT 1 FROM project_milestone_work w WHERE w.team_id = t.id AND w.status = 'submitted'))))
        ELSE (SELECT count(*) FROM activity_attempts at WHERE at.activity_id = a.id AND at.status = 'submitted') END)::bigint AS waiting
FROM learning_activities a
JOIN curriculum_classlevel cl ON cl.id = a.class_level_id
JOIN curriculum_subject s ON s.id = a.subject_id
LEFT JOIN institutions_institution i ON i.id = a.institution_id
WHERE (a.origin = 'school' AND a.institution_id = ANY(sqlc.arg(schools)::bigint[])
       AND (a.created_by = sqlc.arg(person)::bigint
            OR (a.kind <> 'project' -- a project is its creator's alone
                AND (a.institution_id = ANY(sqlc.arg(leads)::bigint[])
                     OR teaches_level_subject(sqlc.arg(person)::bigint, a.institution_id, a.class_level_id, a.subject_id, a.audience_class_id)))))
   OR (a.origin = 'maple' AND sqlc.arg(platform_admin)::bool)
ORDER BY a.updated_at DESC, a.id DESC
LIMIT 200;

-- name: LearnerActivities :many
-- A class and subject's activities of one kind the learner may see, with their attempt's status ('' before they start).
-- A follow-up task is never among them: a learner meets one through their follow-ups (follow_ups.sql).
SELECT a.id, a.title, a.framing, a.origin, a.status, a.due_at, a.published_at, cardinality(a.tasks)::int AS steps,
       coalesce(at.status, '')::text AS attempt_status, learning_activity_outcomes_verified(a.id)::boolean AS outcomes_verified
FROM learning_activities a
LEFT JOIN activity_attempts at ON at.activity_id = a.id AND at.learner_id = sqlc.arg(learner_id)
WHERE a.kind = sqlc.arg(kind) AND a.class_level_id = sqlc.arg(class_level_id) AND a.subject_id = sqlc.arg(subject_id)
  AND (a.status = 'published' OR (a.status = 'archived' AND at.id IS NOT NULL))
  AND (a.origin = 'maple' OR a.institution_id = ANY(sqlc.arg(schools)::bigint[]))
  AND NOT a.follow_up_only AND learning_activity_reaches(a.id, sqlc.arg(learner_id))
ORDER BY a.published_at DESC NULLS LAST, a.id DESC;

-- name: LearnerMayOpen :one
-- A follow-up task opens only to a learner it is scheduled for, once its window has opened; a learner who started
-- one keeps reading their work if the follow-up is cancelled afterwards. Reading work of their own goes on after they have
-- left the school that set it; changing it doesn't.
SELECT EXISTS (
    SELECT 1 FROM learning_activities a
    WHERE a.id = sqlc.arg(id) AND a.kind = ANY(sqlc.arg(kinds)::text[]) AND a.class_level_id = sqlc.arg(class_level_id) AND a.subject_id = sqlc.arg(subject_id)
      AND (a.status = 'published' OR (a.status = 'archived' AND EXISTS (
          SELECT 1 FROM activity_attempts at WHERE at.activity_id = a.id AND at.learner_id = sqlc.arg(learner_id))))
      AND (a.origin = 'maple' OR a.institution_id = ANY(sqlc.arg(schools)::bigint[])
           OR (sqlc.arg(reading)::bool AND EXISTS (SELECT 1 FROM activity_attempts at WHERE at.activity_id = a.id AND at.learner_id = sqlc.arg(learner_id))))
      AND ((NOT a.follow_up_only AND learning_activity_reaches(a.id, sqlc.arg(learner_id)))
           OR EXISTS (SELECT 1 FROM activity_follow_ups f WHERE f.activity_id = a.id AND f.learner_id = sqlc.arg(learner_id)
                        AND f.status <> 'cancelled' AND f.opens_at <= now())
           OR EXISTS (SELECT 1 FROM activity_attempts at WHERE at.activity_id = a.id AND at.learner_id = sqlc.arg(learner_id)))
)::bool;

-- name: LearnerPastWork :one
-- Where a learner's own work on an activity belongs, whatever they study now: only work they have handed in.
SELECT a.class_level_id, a.subject_id FROM activity_attempts at JOIN learning_activities a ON a.id = at.activity_id
WHERE at.activity_id = sqlc.arg(activity_id) AND at.learner_id = sqlc.arg(learner_id) AND at.submissions > 0;

-- name: LearnerAttempt :one
SELECT * FROM activity_attempts WHERE activity_id = sqlc.arg(activity_id) AND learner_id = sqlc.arg(learner_id);

-- name: StartAttempt :exec
-- New work is pinned to the activity's newest guidance (none where the activity has none); work already started
-- keeps what it has.
INSERT INTO activity_attempts (activity_id, learner_id, guidance_id)
VALUES (sqlc.arg(activity_id), sqlc.arg(learner_id),
        (SELECT g.id FROM activity_guidance g WHERE g.activity_id = sqlc.arg(activity_id) ORDER BY g.version DESC LIMIT 1))
ON CONFLICT (activity_id, learner_id) DO NOTHING;

-- name: LockAttempt :one
SELECT * FROM activity_attempts WHERE activity_id = sqlc.arg(activity_id) AND learner_id = sqlc.arg(learner_id) FOR UPDATE;

-- name: SaveAttempt :exec
-- Every change the learner makes to their work counts as a revision of it. work is the same work step by step, for
-- work written on the activity page; null for work written as plain text.
UPDATE activity_attempts SET understanding = sqlc.arg(understanding), plan = sqlc.arg(plan), response = sqlc.arg(response),
    evidence = sqlc.arg(evidence), self_assessment = sqlc.arg(self_assessment), work = sqlc.narg(work), saved_at = now(),
    revision = revision + 1
WHERE id = sqlc.arg(id);

-- name: SubmitAttempt :exec
UPDATE activity_attempts SET status = 'submitted', submitted_at = now(), saved_at = now(), submissions = submissions + 1,
    revision = revision + 1
WHERE id = $1;

-- name: KeepSubmission :exec
-- Keeps the work as it was just handed in (SubmitAttempt first): the hand-in's number, the attempt's revision and
-- everything the learner wrote.
INSERT INTO activity_submissions (attempt_id, number, revision, understanding, plan, response, evidence, self_assessment, submitted_at, work)
SELECT at.id, at.submissions, at.revision, at.understanding, at.plan, at.response, at.evidence, at.self_assessment, at.submitted_at, at.work
FROM activity_attempts at WHERE at.id = $1;

-- name: AttemptSubmissions :many
-- Every hand-in of an attempt, the first one first.
SELECT number, revision, understanding, plan, response, evidence, self_assessment, submitted_at, work
FROM activity_submissions WHERE attempt_id = $1 ORDER BY number;

-- name: SaveSecondPart :exec
-- The learner's answer to the activity's second part, which counts as a revision of their work like any change.
UPDATE activity_attempts SET second_response = sqlc.arg(response), second_answers = sqlc.narg(answers), saved_at = now(),
    revision = revision + 1
WHERE id = sqlc.arg(id);

-- name: SubmitSecondPart :exec
-- Hands in the second part, which locks it. The work's status stays as it is: the first answer is already with the
-- teacher.
UPDATE activity_attempts SET second_submitted_at = now(), saved_at = now(), revision = revision + 1 WHERE id = $1;

-- name: SaveReflection :exec
UPDATE activity_attempts SET reflection = sqlc.arg(reflection), saved_at = now(), revision = revision + 1 WHERE id = sqlc.arg(id);

-- name: LatestAssessment :one
-- The assessment that stands: the newest. A correction is newer than the assessment it replaces.
SELECT x.id, x.outcome, x.feedback, x.assessed_at, coalesce(u.full_name, '')::text AS assessor_name,
       x.score_relevance, x.score_accuracy, x.score_coherence, x.score_excellence,
       coalesce(x.basis_scores, '{}')::smallint[] AS basis_scores, (x.supersedes_id IS NOT NULL)::boolean AS corrected
FROM activity_assessments x LEFT JOIN accounts_user u ON u.id = x.assessor_id
WHERE x.attempt_id = $1 ORDER BY x.assessed_at DESC, x.id DESC LIMIT 1;

-- name: AttemptAssessments :many
-- Every assessment made of an attempt, the first one first: work returned, work assessed, and each correction with
-- its reason. superseded marks one a correction replaced.
-- score is the marks it gave, or -1 where it gave none (work returned, or assessed by level alone).
SELECT x.id, x.outcome, x.feedback, x.assessed_at, coalesce(u.full_name, '')::text AS assessor_name,
       x.correction_reason, x.correction_kind, (x.superseded_at IS NOT NULL)::boolean AS superseded,
       COALESCE((SELECT sum(ac.marks) FROM activity_assessment_criteria ac WHERE ac.assessment_id = x.id AND x.outcome = 'assessed'), -1)::int AS score
FROM activity_assessments x LEFT JOIN accounts_user u ON u.id = x.assessor_id
WHERE x.attempt_id = $1 ORDER BY x.assessed_at, x.id;

-- name: SupersedeAssessment :exec
-- Marks an assessment replaced by a correction; it stays on record.
UPDATE activity_assessments SET superseded_at = now() WHERE id = $1 AND superseded_at IS NULL;

-- name: SupersedeEvidence :one
-- Stops an assessment's competency evidence counting, and answers with when it was first recorded so that the
-- corrected evidence can stand at the same time (null when the assessment recorded none).
WITH replaced AS (
    UPDATE competency_evidence SET superseded_at = now()
    WHERE source_kind = sqlc.arg(source_kind) AND source_id = sqlc.arg(source_id) AND superseded_at IS NULL
    RETURNING recorded_at
)
SELECT min(recorded_at)::timestamptz AS recorded_at FROM replaced;

-- name: AssessmentCriteria :many
SELECT criterion_id, level, marks, comment FROM activity_assessment_criteria WHERE assessment_id = $1;

-- name: WaitingAttempts :many
-- Submitted attempts of Activities of Integration and practicals a teacher may assess, oldest first (a project's
-- wait by team): work on what they made, their own learners' in its subject, all of a school they lead, and independent
-- learners' they set work in the subject.
SELECT at.id, at.activity_id, a.kind, a.title, cl.name::text AS class_name, s.name::text AS subject_name, at.learner_id,
       u.full_name::text AS learner_name, at.submitted_at, at.submissions, a.due_at,
       EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = at.learner_id AND m.status = 'active')::bool AS at_school,
       -- What it is marked out of, or -1 where no criterion carries marks.
       coalesce((SELECT sum(c.max_marks) FROM assessment_rubric_criteria c WHERE c.rubric_id = a.rubric_id), -1)::int AS total_marks
FROM activity_attempts at
JOIN learning_activities a ON a.id = at.activity_id
JOIN curriculum_classlevel cl ON cl.id = a.class_level_id
JOIN curriculum_subject s ON s.id = a.subject_id
JOIN accounts_user u ON u.id = at.learner_id
WHERE at.status = 'submitted' AND a.kind IN ('integration', 'practical')
  AND (EXISTS (SELECT 1 FROM institutions_institutionmembership lm
               WHERE lm.user_id = at.learner_id AND lm.status = 'active' AND lm.institution_id = ANY(sqlc.arg(schools)::bigint[])
                 AND (a.origin = 'maple' OR a.institution_id = lm.institution_id)
                 AND (a.created_by = sqlc.arg(assessor)::bigint AND a.origin = 'school'
                      OR lm.institution_id = ANY(sqlc.arg(leads)::bigint[])
                      OR teaches_learner_subject(sqlc.arg(assessor)::bigint, at.learner_id, a.subject_id)))
       -- An independent learner's Maple work goes to the teachers who set them work in its subject and class.
       OR (a.origin = 'maple'
           AND NOT EXISTS (SELECT 1 FROM institutions_institutionmembership lm WHERE lm.user_id = at.learner_id AND lm.status = 'active')
           AND EXISTS (SELECT 1 FROM assessments_submission sub
                       JOIN assessments_assessment asm ON asm.id = sub.assessment_id
                       JOIN curriculum_topic tp ON tp.id = asm.topic_id
                       WHERE sub.student_id = at.learner_id AND asm.created_by_id = sqlc.arg(assessor)::bigint
                         AND tp.subject_id = a.subject_id AND tp.class_level_id = a.class_level_id)))
ORDER BY at.submitted_at, at.id
LIMIT 200;

-- name: AssessableAttempt :one
-- An attempt the teacher may assess, whatever its status, with its learner's name: they made the activity, teach the
-- learner its subject, or lead the learner's school. Work on a project is for the teacher who created or set it, and
-- nobody else (marks_project_of). Work the school marked stays open to it after the learner has left: to its leaders, and to
-- the teachers of the class they were in.
SELECT at.id, at.activity_id, at.learner_id, at.status, at.plan, at.response, at.evidence, at.self_assessment, at.reflection,
       at.submissions, at.started_at, at.saved_at, at.submitted_at, at.revision, at.understanding, at.guidance_id,
       at.second_response, at.second_submitted_at, at.work, at.second_answers, u.full_name::text AS learner_name
FROM activity_attempts at
JOIN learning_activities a ON a.id = at.activity_id
JOIN accounts_user u ON u.id = at.learner_id
WHERE at.id = sqlc.arg(id)
  AND (a.kind <> 'project' OR marks_project_of(sqlc.arg(assessor)::bigint, a.id, at.learner_id))
  AND (EXISTS (SELECT 1 FROM institutions_institutionmembership lm
               WHERE lm.user_id = at.learner_id AND lm.institution_id = ANY(sqlc.arg(schools)::bigint[])
                 AND (lm.status = 'active' OR activity_marked_at(at.id, lm.institution_id))
                 AND (a.origin = 'maple' OR a.institution_id = lm.institution_id)
                 AND (a.kind = 'project' OR a.created_by = sqlc.arg(assessor)::bigint AND a.origin = 'school'
                      OR lm.institution_id = ANY(sqlc.arg(leads)::bigint[])
                      OR teaches_learner_subject(sqlc.arg(assessor)::bigint, at.learner_id, a.subject_id)
                      OR EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
                                 WHERE e.student_id = at.learner_id AND e.status <> 'active' AND c.institution_id = lm.institution_id
                                   AND c.class_level_id = a.class_level_id AND activity_marked_at(at.id, c.institution_id)
                                   AND teaches_class_subject(sqlc.arg(assessor)::bigint, c.id, a.subject_id))))
       -- An independent learner's Maple work goes to the teachers who set them work in its subject and class.
       OR (a.origin = 'maple'
           AND NOT EXISTS (SELECT 1 FROM institutions_institutionmembership lm WHERE lm.user_id = at.learner_id AND lm.status = 'active')
           AND EXISTS (SELECT 1 FROM assessments_submission sub
                       JOIN assessments_assessment asm ON asm.id = sub.assessment_id
                       JOIN curriculum_topic tp ON tp.id = asm.topic_id
                       WHERE sub.student_id = at.learner_id AND asm.created_by_id = sqlc.arg(assessor)::bigint
                         AND tp.subject_id = a.subject_id AND tp.class_level_id = a.class_level_id)));

-- name: LockAttemptByID :one
SELECT status FROM activity_attempts WHERE id = $1 FOR UPDATE;

-- name: AddAssessment :one
INSERT INTO activity_assessments (attempt_id, assessor_id, outcome, feedback, score_relevance, score_accuracy,
                                  score_coherence, score_excellence, basis_scores, supersedes_id, correction_reason,
                                  correction_kind)
VALUES (sqlc.arg(attempt_id), sqlc.arg(assessor_id), sqlc.arg(outcome), sqlc.arg(feedback), sqlc.narg(score_relevance),
        sqlc.narg(score_accuracy), sqlc.narg(score_coherence), sqlc.narg(score_excellence),
        CASE WHEN cardinality(sqlc.arg(basis_scores)::smallint[]) > 0 THEN sqlc.arg(basis_scores)::smallint[] END,
        sqlc.narg(supersedes_id), sqlc.arg(correction_reason), sqlc.arg(correction_kind))
RETURNING id;

-- name: AddAssessmentCriterion :exec
INSERT INTO activity_assessment_criteria (assessment_id, criterion_id, level, marks, comment)
VALUES (sqlc.arg(assessment_id), sqlc.arg(criterion_id), sqlc.arg(level), sqlc.narg(marks), sqlc.arg(comment));

-- name: SetAttemptStatus :exec
UPDATE activity_attempts SET status = sqlc.arg(status) WHERE id = sqlc.arg(id);

-- name: AddCompetencyEvidence :exec
-- recorded_at is given only for a correction, whose evidence stands at the time of the evidence it replaces.
INSERT INTO competency_evidence (learner_id, competency_id, level, source_kind, source_id, verified_by, recorded_at)
VALUES (sqlc.arg(learner_id), sqlc.arg(competency_id), sqlc.arg(level), sqlc.arg(source_kind), sqlc.arg(source_id), sqlc.arg(verified_by),
        coalesce(sqlc.narg(recorded_at)::timestamptz, now()));

-- A learner's construct record (N5d, docs/curriculum-ncdc.md section 11): each construct of an Advanced Secondary
-- subject with the learner's assessed Activities of Integration on it combined by their bases (Assessment Framework
-- p. 16), and the descriptor of each level. The record is the school's; it is never a UNEB result.

-- name: RecordConstructs :many
SELECT id, number, name FROM curriculum_assessment_constructs
WHERE version_id = sqlc.arg(version_id) AND subject_id = sqlc.arg(subject_id)
ORDER BY number;

-- name: RecordDescriptors :many
SELECT construct_id, level, descriptor, pages FROM curriculum_construct_descriptors
WHERE construct_id = ANY(sqlc.arg(construct_ids)::bigint[]);

-- name: RecordScores :many
-- Each learner's Activities of Integration on each construct whose latest assessment marked the work assessed with
-- its bases scored: how many, their scores added and their bases counted.
SELECT at.learner_id, a.construct_id::bigint AS construct_id, count(*)::int AS activities,
       sum(x.total)::int AS total, sum(cardinality(x.basis_scores))::int AS bases
FROM activity_attempts at
JOIN learning_activities a ON a.id = at.activity_id AND a.kind = 'integration'
JOIN LATERAL (SELECT y.outcome, y.basis_scores, (SELECT sum(s) FROM unnest(y.basis_scores) s)::int AS total
              FROM activity_assessments y WHERE y.attempt_id = at.id
              ORDER BY y.assessed_at DESC, y.id DESC LIMIT 1) x ON true
WHERE at.learner_id = ANY(sqlc.arg(learner_ids)::bigint[]) AND a.construct_id = ANY(sqlc.arg(construct_ids)::bigint[])
  AND x.outcome = 'assessed' AND cardinality(x.basis_scores) > 0
GROUP BY at.learner_id, a.construct_id;

-- An activity's guidance (docs/learning-framework.md, section 4, steps 4 and 5): published in versions, never changed.

-- name: PublishedFramework :one
-- Maple's framework in force: the newest published version.
SELECT id FROM learning_frameworks
WHERE institution_id IS NULL AND key = 'maple-think' AND locale = 'en' AND status = 'published'
ORDER BY version DESC LIMIT 1;

-- name: AddGuidance :one
-- The activity's next version of guidance. The caller holds the activity's row lock, so versions never collide.
INSERT INTO activity_guidance (activity_id, version, framework_id, mode, understand_prompt, plan_prompt, solve_prompt,
                               reflect_prompt, playbook_allowed, published_by, detail)
SELECT sqlc.arg(activity_id), coalesce(max(g.version), 0) + 1, sqlc.arg(framework_id), sqlc.arg(mode), sqlc.arg(understand_prompt),
       sqlc.arg(plan_prompt), sqlc.arg(solve_prompt), sqlc.arg(reflect_prompt), sqlc.arg(playbook_allowed), sqlc.arg(published_by),
       sqlc.narg(detail)
FROM activity_guidance g WHERE g.activity_id = sqlc.arg(activity_id)
RETURNING id;

-- name: GuidanceByID :one
SELECT g.id, g.version, g.mode, g.understand_prompt, g.plan_prompt, g.solve_prompt, g.reflect_prompt, g.playbook_allowed,
       g.published_at, g.detail, f.key AS framework_key, f.version AS framework_version,
       f.understand_label, f.plan_label, f.solve_label, f.reflect_label
FROM activity_guidance g JOIN learning_frameworks f ON f.id = g.framework_id
WHERE g.id = $1;

-- name: LatestGuidance :one
-- The activity's newest guidance, with how many versions there have been.
SELECT g.id, (SELECT count(*) FROM activity_guidance x WHERE x.activity_id = g.activity_id)::int AS versions
FROM activity_guidance g WHERE g.activity_id = $1 ORDER BY g.version DESC LIMIT 1;

-- name: ActivityClassTeacher :one
-- The teacher of a class the learner has an active place in, for the activity page's teacher card: their name, and
-- the handle of their public page when it is published (where a learner may write to them), and the picture kept
-- for them among the site's own: their published page's, or their account's ("" for none).
SELECT u.id, u.full_name::text AS name, COALESCE(s.handle, '')::text AS page,
       COALESCE(NULLIF(s.avatar_asset, ''), NULLIF(u.photo_key, ''), '')::text AS picture
FROM classes_class c
JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = sqlc.arg(learner) AND e.status = 'active'
JOIN accounts_user u ON u.id = c.teacher_id
LEFT JOIN teacher_storefronts s ON s.user_id = u.id AND s.published
WHERE c.id = sqlc.arg(class)
LIMIT 1;

-- name: ActivityClassSquad :one
-- The class's study squad that takes up an activity, for a learner who is in it today (00375's rule of who is in a
-- squad). A learner may be in several of the class's: the one that studies a topic of the activity comes first.
SELECT s.id, s.slug, s.name,
       (SELECT count(*)::int FROM study_squad_standing_members m WHERE m.squad_id = s.id) AS members
FROM study_squads s
WHERE s.class_id = sqlc.arg(class)
  AND EXISTS (SELECT 1 FROM study_squad_standing_members m WHERE m.squad_id = s.id AND m.user_id = sqlc.arg(learner))
ORDER BY EXISTS (SELECT 1 FROM learning_activity_topics t WHERE t.activity_id = sqlc.arg(activity) AND t.topic_id = s.topic_id) DESC, s.id
LIMIT 1;

-- name: ActivitySquadFaces :many
-- The pictures of a squad's members, for the faces on the activity page's squad card.
SELECT m.avatar_asset::text AS face
FROM study_squad_standing_members m
WHERE m.squad_id = sqlc.arg(squad) AND m.avatar_asset <> ''
ORDER BY m.sort_order, m.user_id
LIMIT sqlc.arg(faces);

-- name: ActivityClassQueue :many
-- Every learner the activity is given to with a place today in a class of its level and subject, at the schools given, with the
-- work they have handed in for the activity (a draft is theirs alone and is not read), the marks of the assessment
-- that stands, and whether a follow-up of the work has opened and is still owed. A learner in two such classes is
-- listed once, through the class made first. stream is the learner's stream at that level in that school today (the
-- one made first, should the records hold two), or '' for a learner in none. A learner who has left the class stays in
-- it for the work the school marked.
SELECT DISTINCT ON (u.id) u.id AS learner_id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS learner_name,
       COALESCE(u.photo_key, '')::text AS picture, c.id AS class_id, c.title::text AS class_name,
       COALESCE((SELECT s.title FROM classes_class s
                 JOIN classes_classenrollment se ON se.enrolled_class_id = s.id AND se.status = 'active'
                 WHERE s.is_stream AND s.institution_id = c.institution_id AND s.class_level_id = c.class_level_id
                   AND se.student_id = u.id
                 ORDER BY s.id LIMIT 1), '')::text AS stream,
       at.id AS attempt_id, COALESCE(at.status, '')::text AS attempt_status, COALESCE(at.submissions, 0)::int AS submissions,
       at.submitted_at,
       -- The marks given, or -1 where the work is not assessed or was assessed by level alone.
       COALESCE((SELECT sum(ac.marks)
                 FROM activity_assessments x JOIN activity_assessment_criteria ac ON ac.assessment_id = x.id
                 WHERE at.status = 'assessed' AND x.outcome = 'assessed'
                   AND x.id = (SELECT max(y.id) FROM activity_assessments y WHERE y.attempt_id = at.id AND y.superseded_at IS NULL)), -1)::int AS score,
       -- A plan's check is queued where its teacher asked for that, as is a retention day that has come with no check set.
       (EXISTS (SELECT 1 FROM activity_follow_ups f LEFT JOIN activity_follow_up_plans fp ON fp.id = f.plan_id
                WHERE f.source_attempt_id = at.id AND f.status = 'scheduled' AND f.opens_at <= now()
                  AND (fp.id IS NULL OR 'teacher_queue' = ANY(fp.notices)))
        OR EXISTS (SELECT 1 FROM follow_up_retention_waiting w
                   WHERE w.source_attempt_id = at.id AND w.queued AND w.retention_on <= (now() AT TIME ZONE 'Africa/Kampala')::date))::boolean AS follow_up_owed,
       -- A suggestion is ready for the work as it stands (assistVersion in Go writes the same version).
       EXISTS (SELECT 1 FROM marking_assists m WHERE m.attempt_id = at.id AND m.status = 'ready'
               AND m.work_version = at.submissions::text || CASE WHEN at.second_submitted_at IS NULL THEN '' ELSE '+2' END)::boolean AS suggested
FROM classes_class c
JOIN institutions_institutionsubject offered ON offered.id = c.institution_subject_id
JOIN classes_classenrollment e ON e.enrolled_class_id = c.id
JOIN accounts_user u ON u.id = e.student_id
LEFT JOIN activity_attempts at ON at.activity_id = sqlc.arg(activity) AND at.learner_id = u.id AND at.status <> 'in_progress'
WHERE c.institution_id = ANY(sqlc.arg(schools)::bigint[]) AND (e.status = 'active' OR activity_marked_at(at.id, c.institution_id))
  AND c.class_level_id = sqlc.arg(class_level) AND offered.subject_id = sqlc.arg(subject)
  -- Another teacher's class is read only by who made the work and by the school's leaders.
  AND (sqlc.arg(every_class)::bool OR c.institution_id = ANY(sqlc.arg(leads)::bigint[])
       OR teaches_class_subject(sqlc.arg(teacher)::bigint, c.id, offered.subject_id))
  AND learning_activity_given(sqlc.arg(activity), u.id)
ORDER BY u.id, (e.status = 'active') DESC, c.id
LIMIT 1000;

-- name: WorkMarks :many
-- The teacher's marks on the lines of one hand-in of an attempt.
SELECT part, line, highlighted, mark FROM activity_work_marks
WHERE attempt_id = sqlc.arg(attempt_id) AND submission = sqlc.arg(submission);

-- name: WorkComments :many
-- The teacher's comments on the lines of one hand-in of an attempt, the first written first.
SELECT c.id, c.part, c.line, c.body, COALESCE(u.full_name, '')::text AS author_name, c.created_at
FROM activity_work_comments c LEFT JOIN accounts_user u ON u.id = c.author_id
WHERE c.attempt_id = sqlc.arg(attempt_id) AND c.submission = sqlc.arg(submission)
ORDER BY c.id;

-- name: SetWorkMark :exec
-- Marks a line of a hand-in, replacing what the line carried.
INSERT INTO activity_work_marks (attempt_id, submission, part, line, highlighted, mark, marked_by)
VALUES (sqlc.arg(attempt_id), sqlc.arg(submission), sqlc.arg(part), sqlc.arg(line), sqlc.arg(highlighted), sqlc.narg(mark), sqlc.arg(marked_by))
ON CONFLICT (attempt_id, submission, part, line)
DO UPDATE SET highlighted = EXCLUDED.highlighted, mark = EXCLUDED.mark, marked_by = EXCLUDED.marked_by, marked_at = now();

-- name: CountWorkComments :one
SELECT count(*)::int FROM activity_work_comments
WHERE attempt_id = sqlc.arg(attempt_id) AND submission = sqlc.arg(submission) AND part = sqlc.arg(part) AND line = sqlc.arg(line);

-- name: AddWorkComment :exec
INSERT INTO activity_work_comments (attempt_id, submission, part, line, author_id, body)
VALUES (sqlc.arg(attempt_id), sqlc.arg(submission), sqlc.arg(part), sqlc.arg(line), sqlc.arg(author_id), sqlc.arg(body));

-- name: MayManageSchoolActivity :one
-- Whether a school's activity is this person's to open and change: they made it, or it is no project and they teach its
-- class or lead the school.
SELECT EXISTS (
    SELECT 1 FROM learning_activities a
    WHERE a.id = sqlc.arg(id) AND a.origin = 'school' AND a.institution_id = ANY(sqlc.arg(schools)::bigint[])
      AND (a.created_by = sqlc.arg(person)::bigint
           OR (a.kind <> 'project'
               AND (a.institution_id = ANY(sqlc.arg(leads)::bigint[])
                    OR teaches_level_subject(sqlc.arg(person)::bigint, a.institution_id, a.class_level_id, a.subject_id, a.audience_class_id)))))::bool;
