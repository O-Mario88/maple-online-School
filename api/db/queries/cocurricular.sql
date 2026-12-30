-- A school's co-curricular programme and record (migration 00087, docs/curriculum-ncdc.md section 14, N8a). The
-- handler checks who may read or change an activity before any of these run.

-- name: CoSchool :one
-- A school, its country and level, and whether the user leads its co-curricular programme.
SELECT i.id, i.name, i.country_code, i.school_level,
       EXISTS (SELECT 1 FROM institutions_institutionmembership m
               WHERE m.institution_id = i.id AND m.user_id = sqlc.arg(user_id) AND m.status = 'active'
                 AND m.role = ANY(sqlc.arg(lead_roles)::text[]))::boolean AS leads
FROM institutions_institution i
WHERE i.id = sqlc.arg(school);

-- name: CoSchoolClasses :many
-- The classes Maple teaches in a country's curriculum, at the school's level when it names one.
SELECT cl.id, cl.name
FROM curriculum_country c
JOIN curriculum_curriculumtrack t ON t.country_id = c.id
JOIN curriculum_educationlevel el ON el.track_id = t.id
JOIN curriculum_classlevel cl ON cl.level_id = el.id AND cl.offered
WHERE c.code = sqlc.arg(country)::text
  AND (sqlc.arg(school_level)::text NOT IN ('primary', 'secondary') OR lower(el.name) LIKE '%' || sqlc.arg(school_level)::text || '%')
ORDER BY cl.internal_canonical_grade, cl.id;

-- name: CoSchoolStaff :many
-- The school's active staff, who may be patrons, each with one of their roles.
SELECT DISTINCT ON (u.id) u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name, m.role
FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
WHERE m.institution_id = sqlc.arg(school) AND m.status = 'active' AND m.role = ANY(sqlc.arg(staff_roles)::text[])
ORDER BY u.id, m.role;

-- name: CoSchoolLearners :many
-- The school's active learners with their class: the one they chose on /get-started, else the class level of their
-- latest class at the school, else none (0).
SELECT u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name,
       COALESCE(s.class_level_id, e.class_level_id, 0)::bigint AS class_level_id, COALESCE(cl.name, '')::text AS class_name
FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
LEFT JOIN account_setups s ON s.account_id = u.id
LEFT JOIN LATERAL (
    SELECT c.class_level_id FROM classes_classenrollment ce
    JOIN classes_class c ON c.id = ce.enrolled_class_id
    WHERE ce.student_id = u.id AND c.institution_id = m.institution_id AND ce.status = 'active'
    ORDER BY ce.enrolled_at DESC LIMIT 1
) e ON true
LEFT JOIN curriculum_classlevel cl ON cl.id = COALESCE(s.class_level_id, e.class_level_id)
WHERE m.institution_id = $1 AND m.role = 'student' AND m.status = 'active'
ORDER BY name, u.id
LIMIT 5000;

-- name: CoPlacedLearners :many
-- The learners who belong to at least one of the school's current activities.
SELECT DISTINCT mb.learner_id
FROM co_curricular_members mb
JOIN co_curricular_activities a ON a.id = mb.activity_id
WHERE a.institution_id = $1 AND a.archived_at IS NULL;

-- name: CoActivities :many
-- The school's current activities with how many members each has.
SELECT a.id, a.kind, a.club_area, a.name, a.description, a.meeting_day, a.start_time, a.end_time,
       (SELECT count(*) FROM co_curricular_members mb WHERE mb.activity_id = a.id)::int AS members_count
FROM co_curricular_activities a
WHERE a.institution_id = $1 AND a.archived_at IS NULL
ORDER BY a.meeting_day NULLS LAST, a.start_time NULLS LAST, a.name, a.id;

-- name: CoActivityClasses :many
SELECT ac.activity_id, cl.id, cl.name
FROM co_curricular_activity_classes ac
JOIN co_curricular_activities a ON a.id = ac.activity_id
JOIN curriculum_classlevel cl ON cl.id = ac.class_level_id
WHERE a.institution_id = $1
ORDER BY ac.activity_id, cl.internal_canonical_grade, cl.id;

-- name: CoActivityPatrons :many
SELECT p.activity_id, u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name
FROM co_curricular_patrons p
JOIN co_curricular_activities a ON a.id = p.activity_id
JOIN accounts_user u ON u.id = p.user_id
WHERE a.institution_id = $1
ORDER BY p.activity_id, name, u.id;

-- name: CreateCoActivity :one
INSERT INTO co_curricular_activities (institution_id, kind, club_area, name, description, meeting_day, start_time, end_time, created_by)
VALUES (sqlc.arg(institution_id), sqlc.arg(kind), sqlc.narg(club_area), sqlc.arg(name), sqlc.arg(description),
        sqlc.narg(meeting_day), sqlc.narg(start_time), sqlc.narg(end_time), sqlc.arg(created_by))
RETURNING id;

-- name: UpdateCoActivity :execrows
UPDATE co_curricular_activities
SET kind = sqlc.arg(kind), club_area = sqlc.narg(club_area), name = sqlc.arg(name), description = sqlc.arg(description),
    meeting_day = sqlc.narg(meeting_day), start_time = sqlc.narg(start_time), end_time = sqlc.narg(end_time), updated_at = now()
WHERE id = sqlc.arg(id) AND institution_id = sqlc.arg(institution_id) AND archived_at IS NULL;

-- name: ArchiveCoActivity :execrows
UPDATE co_curricular_activities SET archived_at = now(), updated_at = now()
WHERE id = $1 AND institution_id = $2 AND archived_at IS NULL;

-- name: ClearCoActivityClasses :exec
DELETE FROM co_curricular_activity_classes WHERE activity_id = $1;

-- name: AddCoActivityClasses :exec
INSERT INTO co_curricular_activity_classes (activity_id, class_level_id)
SELECT sqlc.arg(activity_id), unnest(sqlc.arg(class_level_ids)::bigint[]);

-- name: ClearCoPatrons :exec
DELETE FROM co_curricular_patrons WHERE activity_id = $1;

-- name: AddCoPatrons :exec
INSERT INTO co_curricular_patrons (activity_id, user_id)
SELECT sqlc.arg(activity_id), unnest(sqlc.arg(user_ids)::bigint[]);

-- name: PatronActivities :many
-- The current activities a user is patron of, at schools where they are still active staff.
SELECT a.id, a.institution_id, i.name AS school_name, a.kind, a.club_area, a.name, a.meeting_day, a.start_time, a.end_time,
       (SELECT count(*) FROM co_curricular_members mb WHERE mb.activity_id = a.id)::int AS members_count
FROM co_curricular_patrons p
JOIN co_curricular_activities a ON a.id = p.activity_id AND a.archived_at IS NULL
JOIN institutions_institution i ON i.id = a.institution_id
WHERE p.user_id = sqlc.arg(user_id)
  AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
              WHERE m.institution_id = a.institution_id AND m.user_id = p.user_id AND m.status = 'active'
                AND m.role = ANY(sqlc.arg(staff_roles)::text[]))
ORDER BY a.meeting_day NULLS LAST, a.start_time NULLS LAST, a.name, a.id;

-- name: CoActivity :one
-- One current activity, and whether the user is its patron (still on the school's staff) or leads the programme.
SELECT a.id, a.institution_id, i.name AS school_name, a.kind, a.club_area, a.name, a.description, a.meeting_day,
       a.start_time, a.end_time,
       (EXISTS (SELECT 1 FROM co_curricular_patrons p WHERE p.activity_id = a.id AND p.user_id = sqlc.arg(user_id))
        AND EXISTS (SELECT 1 FROM institutions_institutionmembership m
                    WHERE m.institution_id = a.institution_id AND m.user_id = sqlc.arg(user_id) AND m.status = 'active'
                      AND m.role = ANY(sqlc.arg(staff_roles)::text[])))::boolean AS is_patron,
       EXISTS (SELECT 1 FROM institutions_institutionmembership m
               WHERE m.institution_id = a.institution_id AND m.user_id = sqlc.arg(user_id) AND m.status = 'active'
                 AND m.role = ANY(sqlc.arg(lead_roles)::text[]))::boolean AS leads
FROM co_curricular_activities a
JOIN institutions_institution i ON i.id = a.institution_id
WHERE a.id = sqlc.arg(id) AND a.archived_at IS NULL;

-- name: CoTerms :many
SELECT id, name, is_active, start_date, end_date FROM scheduling_academicterm
WHERE institution_id = $1 ORDER BY start_date DESC, id DESC;

-- name: CoMembers :many
-- An activity's members with their class, the parent's consent and how many meetings they came to.
SELECT mb.learner_id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name,
       (mb.consent_recorded_at IS NOT NULL)::boolean AS consent,
       (SELECT count(*) FROM co_curricular_attendance at JOIN co_curricular_meetings mt ON mt.id = at.meeting_id
        WHERE mt.activity_id = mb.activity_id AND at.learner_id = mb.learner_id)::int AS meetings_attended
FROM co_curricular_members mb
JOIN accounts_user u ON u.id = mb.learner_id
WHERE mb.activity_id = $1
ORDER BY name, mb.learner_id;

-- name: AddCoMember :execrows
INSERT INTO co_curricular_members (activity_id, learner_id, added_by)
VALUES (sqlc.arg(activity_id), sqlc.arg(learner_id), sqlc.arg(added_by))
ON CONFLICT DO NOTHING;

-- name: RemoveCoMember :execrows
DELETE FROM co_curricular_members WHERE activity_id = $1 AND learner_id = $2;

-- name: SetCoConsent :execrows
UPDATE co_curricular_members
SET consent_recorded_at = CASE WHEN sqlc.arg(consent)::boolean THEN now() END,
    consent_recorded_by = CASE WHEN sqlc.arg(consent)::boolean THEN sqlc.arg(recorded_by)::bigint END
WHERE activity_id = sqlc.arg(activity_id) AND learner_id = sqlc.arg(learner_id);

-- name: CoMeetings :many
-- An activity's meetings, latest first, with who came.
SELECT mt.id, mt.meeting_date, mt.note,
       COALESCE(array_agg(at.learner_id ORDER BY at.learner_id) FILTER (WHERE at.learner_id IS NOT NULL), '{}')::bigint[] AS present_ids
FROM co_curricular_meetings mt
LEFT JOIN co_curricular_attendance at ON at.meeting_id = mt.id
WHERE mt.activity_id = $1
GROUP BY mt.id
ORDER BY mt.meeting_date DESC, mt.id DESC
LIMIT 200;

-- name: CoMeetingOnDate :one
SELECT EXISTS (SELECT 1 FROM co_curricular_meetings
               WHERE activity_id = $1 AND meeting_date = $2 AND id <> sqlc.arg(except_id))::boolean;

-- name: CreateCoMeeting :one
INSERT INTO co_curricular_meetings (activity_id, meeting_date, note, recorded_by)
VALUES (sqlc.arg(activity_id), sqlc.arg(meeting_date), sqlc.arg(note), sqlc.arg(recorded_by))
RETURNING id;

-- name: UpdateCoMeeting :execrows
UPDATE co_curricular_meetings
SET meeting_date = sqlc.arg(meeting_date), note = sqlc.arg(note), recorded_by = sqlc.arg(recorded_by), recorded_at = now()
WHERE id = sqlc.arg(id) AND activity_id = sqlc.arg(activity_id);

-- name: ClearCoAttendance :exec
DELETE FROM co_curricular_attendance WHERE meeting_id = $1;

-- name: AddCoAttendance :exec
INSERT INTO co_curricular_attendance (meeting_id, learner_id)
SELECT sqlc.arg(meeting_id), unnest(sqlc.arg(learner_ids)::bigint[]);

-- name: CoRecords :many
-- The term's records of an activity's members.
SELECT r.learner_id, r.attendance, r.participation, r.interest, r.teamwork, r.initiative, r.leadership, r.skills,
       r.conduct, r.comment, COALESCE(u.full_name, '')::text AS assessed_by_name, r.assessed_at
FROM co_curricular_records r
LEFT JOIN accounts_user u ON u.id = r.assessed_by
WHERE r.activity_id = $1 AND r.term_id = $2;

-- name: SaveCoRecord :exec
INSERT INTO co_curricular_records (activity_id, learner_id, term_id, attendance, participation, interest, teamwork,
                                   initiative, leadership, skills, conduct, comment, assessed_by, assessed_at)
VALUES (sqlc.arg(activity_id), sqlc.arg(learner_id), sqlc.arg(term_id), sqlc.arg(attendance), sqlc.arg(participation),
        sqlc.arg(interest), sqlc.arg(teamwork), sqlc.arg(initiative), sqlc.narg(leadership), sqlc.arg(skills),
        sqlc.arg(conduct), sqlc.arg(comment), sqlc.arg(assessed_by), now())
ON CONFLICT (activity_id, learner_id, term_id) DO UPDATE
SET attendance = EXCLUDED.attendance, participation = EXCLUDED.participation, interest = EXCLUDED.interest,
    teamwork = EXCLUDED.teamwork, initiative = EXCLUDED.initiative, leadership = EXCLUDED.leadership,
    skills = EXCLUDED.skills, conduct = EXCLUDED.conduct, comment = EXCLUDED.comment,
    assessed_by = EXCLUDED.assessed_by, assessed_at = now();

-- name: CoTurns :many
-- A roster's turns, latest first.
SELECT id, turn_date, duty FROM co_curricular_turns WHERE activity_id = $1 ORDER BY turn_date DESC, id DESC LIMIT 200;

-- name: CoTurnLearners :many
SELECT tm.turn_id, u.id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name
FROM co_curricular_turn_members tm
JOIN co_curricular_turns t ON t.id = tm.turn_id
JOIN accounts_user u ON u.id = tm.learner_id
WHERE t.activity_id = $1
ORDER BY tm.turn_id, name, u.id;

-- name: CreateCoTurn :one
INSERT INTO co_curricular_turns (activity_id, turn_date, duty, created_by)
VALUES (sqlc.arg(activity_id), sqlc.arg(turn_date), sqlc.arg(duty), sqlc.arg(created_by))
RETURNING id;

-- name: AddCoTurnLearners :exec
INSERT INTO co_curricular_turn_members (turn_id, learner_id)
SELECT sqlc.arg(turn_id), unnest(sqlc.arg(learner_ids)::bigint[]);

-- name: DeleteCoTurn :execrows
DELETE FROM co_curricular_turns WHERE id = $1 AND activity_id = $2;

-- name: CoVisit :one
SELECT site, visit_date, tasks, tools, safety_rules, reflection, COALESCE(u.full_name, '')::text AS updated_by_name, v.updated_at
FROM co_curricular_visits v
LEFT JOIN accounts_user u ON u.id = v.updated_by
WHERE v.activity_id = $1;

-- name: SaveCoVisit :exec
INSERT INTO co_curricular_visits (activity_id, site, visit_date, tasks, tools, safety_rules, reflection, updated_by, updated_at)
VALUES (sqlc.arg(activity_id), sqlc.arg(site), sqlc.narg(visit_date), sqlc.arg(tasks), sqlc.arg(tools),
        sqlc.arg(safety_rules), sqlc.arg(reflection), sqlc.arg(updated_by), now())
ON CONFLICT (activity_id) DO UPDATE
SET site = EXCLUDED.site, visit_date = EXCLUDED.visit_date, tasks = EXCLUDED.tasks, tools = EXCLUDED.tools,
    safety_rules = EXCLUDED.safety_rules, reflection = EXCLUDED.reflection, updated_by = EXCLUDED.updated_by,
    updated_at = now();

-- name: CoLearnerPlaces :many
-- The schools where the user is an active learner, with their class there as the programme reads it (0 when unknown).
SELECT m.institution_id, COALESCE(s.class_level_id, e.class_level_id, 0)::bigint AS class_level_id
FROM institutions_institutionmembership m
LEFT JOIN account_setups s ON s.account_id = m.user_id
LEFT JOIN LATERAL (
    SELECT c.class_level_id FROM classes_classenrollment ce
    JOIN classes_class c ON c.id = ce.enrolled_class_id
    WHERE ce.student_id = m.user_id AND c.institution_id = m.institution_id AND ce.status = 'active'
    ORDER BY ce.enrolled_at DESC LIMIT 1
) e ON true
WHERE m.user_id = $1 AND m.role = 'student' AND m.status = 'active'
ORDER BY m.institution_id;

-- name: CoLearnerActivities :many
-- The activities a learner belongs to, or once belonged to and has a record in; current ones first.
SELECT a.id, a.institution_id, i.name AS school_name, a.kind, a.club_area, a.name, a.meeting_day, a.start_time,
       a.end_time,
       EXISTS (SELECT 1 FROM co_curricular_members mb
               WHERE mb.activity_id = a.id AND mb.learner_id = sqlc.arg(learner_id))::boolean AS member
FROM co_curricular_activities a
JOIN institutions_institution i ON i.id = a.institution_id
WHERE EXISTS (SELECT 1 FROM co_curricular_members mb WHERE mb.activity_id = a.id AND mb.learner_id = sqlc.arg(learner_id))
   OR EXISTS (SELECT 1 FROM co_curricular_records r WHERE r.activity_id = a.id AND r.learner_id = sqlc.arg(learner_id))
ORDER BY a.archived_at NULLS FIRST, a.meeting_day NULLS LAST, a.start_time NULLS LAST, a.name, a.id;

-- name: CoLearnerRecords :many
-- A learner's records in every activity, newest term first; with a term, that term's alone.
SELECT r.activity_id, a.name AS activity_name, a.kind, r.term_id, t.name AS term_name, r.attendance, r.participation,
       r.interest, r.teamwork, r.initiative, r.leadership, r.skills, r.conduct, r.comment,
       COALESCE(u.full_name, '')::text AS assessed_by_name, r.assessed_at
FROM co_curricular_records r
JOIN co_curricular_activities a ON a.id = r.activity_id
JOIN scheduling_academicterm t ON t.id = r.term_id
LEFT JOIN accounts_user u ON u.id = r.assessed_by
WHERE r.learner_id = sqlc.arg(learner_id)
  AND (sqlc.narg(term_id)::bigint IS NULL OR r.term_id = sqlc.narg(term_id)::bigint)
ORDER BY t.start_date DESC, a.name, a.id;

-- name: CoActivityForJoin :one
-- A current activity a learner may ask to join, with the school it belongs to.
SELECT a.id, a.institution_id, a.kind FROM co_curricular_activities a WHERE a.id = $1 AND a.archived_at IS NULL;

-- name: CoJoinClasses :many
SELECT class_level_id FROM co_curricular_activity_classes WHERE activity_id = $1;

-- name: CoUnrecorded :many
-- The learners with a report card or a mark at the school for the term (a class's cards are written when they are
-- published) who have no co-curricular record in it there, and whether they belong to any of the school's current
-- activities.
WITH reported AS (
  SELECT rc.student_id FROM grading_reportcard rc WHERE rc.institution_id = sqlc.arg(school) AND rc.term_id = sqlc.arg(term_id)
  UNION
  SELECT g.student_id FROM grading_subjectgrade g JOIN classes_class c ON c.id = g.assigned_class_id
  WHERE c.institution_id = sqlc.arg(school) AND g.term_id = sqlc.arg(term_id)
)
SELECT r.student_id, COALESCE(NULLIF(u.full_name, ''), u.email)::text AS name,
       EXISTS (SELECT 1 FROM co_curricular_members mb JOIN co_curricular_activities a ON a.id = mb.activity_id
               WHERE mb.learner_id = r.student_id AND a.institution_id = sqlc.arg(school)
                 AND a.archived_at IS NULL)::boolean AS placed
FROM reported r
JOIN accounts_user u ON u.id = r.student_id
WHERE NOT EXISTS (SELECT 1 FROM co_curricular_records cr JOIN co_curricular_activities a ON a.id = cr.activity_id
                  WHERE cr.learner_id = r.student_id AND cr.term_id = sqlc.arg(term_id) AND a.institution_id = sqlc.arg(school))
ORDER BY name, r.student_id;

-- name: CoSchoolName :one
SELECT name FROM institutions_institution WHERE id = $1;

-- name: HasCoRecord :one
SELECT EXISTS (SELECT 1 FROM co_curricular_records
               WHERE activity_id = sqlc.arg(activity_id) AND learner_id = sqlc.arg(learner_id) AND term_id = sqlc.arg(term_id))::boolean;

-- name: CoPatronIDs :many
SELECT user_id FROM co_curricular_patrons WHERE activity_id = $1 ORDER BY user_id;
