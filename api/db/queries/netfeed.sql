-- School Network's shared content (migration 00018). Every read goes through VisiblePosts, so one rule
-- decides who sees a post: its scope against the viewer's classes, levels, schools and role.

-- name: LearnerPlaces :many
-- The learner's active classes, with each one's school and class level (their verified level).
SELECT c.id AS class_id, c.institution_id AS school_id, c.class_level_id AS level_id
FROM classes_classenrollment e
JOIN classes_class c ON c.id = e.enrolled_class_id
WHERE e.student_id = $1 AND e.status = 'active';

-- name: TaughtPlaces :many
-- The classes a teacher teaches, with each one's school and level.
SELECT c.id AS class_id, c.institution_id AS school_id, c.class_level_id AS level_id
FROM classes_class c
WHERE c.teacher_id = $1;

-- name: MemberSchools :many
-- The verified schools where the person is active staff in one of these roles.
SELECT DISTINCT m.institution_id FROM institutions_institutionmembership m
JOIN institutions_institution i ON i.id = m.institution_id
WHERE m.user_id = $1 AND m.status = 'active' AND i.verified_at IS NOT NULL AND m.role = ANY(sqlc.arg(roles)::text[]);

-- name: UserVerified :one
SELECT (verified_at IS NOT NULL)::boolean FROM accounts_user WHERE id = $1;

-- name: FollowedSchools :many
SELECT school_id FROM net_follows WHERE user_id = $1;

-- name: SchoolVerified :one
-- A school may post officially once its network profile is verified and published.
SELECT EXISTS (SELECT 1 FROM network_profiles WHERE school_id = $1 AND verified_at IS NOT NULL AND published_at IS NOT NULL);

-- name: OwnedMedia :one
SELECT count(*) FROM media_files WHERE id = ANY(sqlc.arg(ids)::uuid[]) AND owner_id = sqlc.arg(owner);

-- name: CreatePost :one
INSERT INTO net_posts (author_id, author_school_id, kind, scope, class_id, school_id, level_id, subject, title, body,
                       answers_visible, due_at, images, resource_media, resource_name, resource_size, resource_kind, status, key_concepts)
VALUES (sqlc.arg(author), sqlc.narg(author_school), sqlc.arg(kind), sqlc.arg(scope), sqlc.narg(class), sqlc.narg(school), sqlc.narg(level),
        sqlc.arg(subject), sqlc.arg(title), sqlc.arg(body), sqlc.arg(answers_visible), sqlc.narg(due_at), sqlc.arg(images)::uuid[],
        sqlc.narg(resource_media), sqlc.arg(resource_name), sqlc.arg(resource_size), sqlc.arg(resource_kind), sqlc.arg(status),
        sqlc.arg(key_concepts)::text[])
RETURNING id;

-- name: VisiblePosts :many
-- Posts the viewer may see, newest first (one post with only_id). A post is seen when it is published
-- (or the viewer wrote it), the viewer hasn't reported it, and its scope allows the viewer.
SELECT p.id, p.author_id, p.author_school_id, p.kind, p.scope, p.class_id, p.school_id, p.level_id, p.subject, p.title, p.body,
       p.answers_visible, p.due_at, p.images, p.resource_media, p.resource_name, p.resource_size, p.resource_kind, p.status, p.created_at,
       p.key_concepts, p.banner_media, p.closed_at, p.reminded_at,
       u.full_name AS author_name, u.role AS author_role,
       COALESCE(si.name, '')::text AS school_name, COALESCE(si.school_level, '')::text AS school_kind,
       (si.id IS NOT NULL AND EXISTS (SELECT 1 FROM network_profiles np WHERE np.school_id = si.id AND np.verified_at IS NOT NULL)) AS school_verified,
       COALESCE(au.name, '')::text AS author_place,
       COALESCE(cl.name, '')::text AS level_name,
       (SELECT count(*) FROM net_reactions r WHERE r.post_id = p.id AND r.kind = 'like')::int AS likes,
       (SELECT count(*) FROM net_reactions r WHERE r.post_id = p.id AND r.kind = 'helpful')::int AS helpfuls,
       (SELECT count(*) FROM net_reactions r WHERE r.post_id = p.id AND r.kind = 'join')::int AS joins,
       (SELECT count(*) FROM net_comments c WHERE c.post_id = p.id AND c.status = 'published')::int AS comments,
       (SELECT count(*) FROM net_answers a WHERE a.post_id = p.id)::int AS answers,
       EXISTS (SELECT 1 FROM net_reactions r WHERE r.post_id = p.id AND r.user_id = sqlc.arg(viewer) AND r.kind = 'like') AS liked,
       EXISTS (SELECT 1 FROM net_reactions r WHERE r.post_id = p.id AND r.user_id = sqlc.arg(viewer) AND r.kind = 'helpful') AS marked_helpful,
       EXISTS (SELECT 1 FROM net_reactions r WHERE r.post_id = p.id AND r.user_id = sqlc.arg(viewer) AND r.kind = 'save') AS saved,
       EXISTS (SELECT 1 FROM net_reactions r WHERE r.post_id = p.id AND r.user_id = sqlc.arg(viewer) AND r.kind = 'join') AS joined,
       EXISTS (SELECT 1 FROM net_answers a WHERE a.post_id = p.id AND a.learner_id = sqlc.arg(viewer)) AS answered,
       (p.author_school_id IS NOT NULL AND p.author_school_id = ANY(sqlc.arg(followed)::bigint[])) AS following
FROM net_posts p
JOIN accounts_user u ON u.id = p.author_id
LEFT JOIN institutions_institution si ON si.id = p.author_school_id
LEFT JOIN curriculum_classlevel cl ON cl.id = p.level_id
LEFT JOIN LATERAL (
  SELECT i.name FROM institutions_institutionmembership m JOIN institutions_institution i ON i.id = m.institution_id
  WHERE m.user_id = p.author_id AND m.status = 'active'
  -- A teacher at two schools is named by the one the viewer knows them from (their class's or their own).
  ORDER BY (EXISTS (SELECT 1 FROM classes_classenrollment e JOIN classes_class vc ON vc.id = e.enrolled_class_id
                    WHERE e.student_id = sqlc.arg(viewer) AND e.status = 'active' AND vc.institution_id = m.institution_id)
            OR EXISTS (SELECT 1 FROM institutions_institutionmembership vm
                       WHERE vm.user_id = sqlc.arg(viewer) AND vm.status = 'active' AND vm.institution_id = m.institution_id)) DESC,
           m.id LIMIT 1) au ON true
WHERE (sqlc.arg(only_id)::bigint = 0 OR p.id = sqlc.arg(only_id))
  -- Words looked for (an ILIKE pattern, or none): the post's own, its school's, and a teacher's name. A learner isn't found by name.
  AND (sqlc.arg(look_for)::text = '' OR p.title ILIKE sqlc.arg(look_for) OR p.body ILIKE sqlc.arg(look_for) OR p.subject ILIKE sqlc.arg(look_for)
       OR si.name ILIKE sqlc.arg(look_for) OR au.name ILIKE sqlc.arg(look_for) OR (u.role = 'teacher' AND u.full_name ILIKE sqlc.arg(look_for)))
  AND p.status <> 'removed'
  AND (p.status = 'published' OR p.author_id = sqlc.arg(viewer))
  AND NOT EXISTS (SELECT 1 FROM net_reports rp WHERE rp.post_id = p.id AND rp.reporter_id = sqlc.arg(viewer))
  AND (
    p.scope = 'public'
    OR (p.scope = 'teachers' AND sqlc.arg(is_teacher)::boolean)
    OR (p.scope = 'class' AND p.class_id = ANY(sqlc.arg(classes)::bigint[]))
    -- One level at one school: its leaders, and its teachers and learners at that level. The viewer's
    -- (school, level) pairs come as "school:level".
    OR (p.scope = 'school_level' AND (
          p.school_id = ANY(sqlc.arg(lead_schools)::bigint[])
          OR (p.school_id::text || ':' || p.level_id::text) = ANY(sqlc.arg(learner_school_levels)::text[])
          OR (p.school_id::text || ':' || p.level_id::text) = ANY(sqlc.arg(teach_school_levels)::text[])))
    OR (p.scope = 'maple_level' AND (p.level_id = ANY(sqlc.arg(learner_levels)::bigint[]) OR p.level_id = ANY(sqlc.arg(teach_levels)::bigint[])))
  )
  AND (
    sqlc.arg(tab)::text = 'all'
    OR (sqlc.arg(tab) = 'following' AND p.author_school_id = ANY(sqlc.arg(followed)::bigint[]))
    OR (sqlc.arg(tab) = 'schools' AND p.author_school_id IS NOT NULL)
    OR (sqlc.arg(tab) = 'teachers' AND p.author_school_id IS NULL AND u.role = 'teacher')
    OR (sqlc.arg(tab) = 'learners' AND u.role = 'student')
    OR (sqlc.arg(tab) = 'from-learners' AND p.kind = 'question' AND u.role = 'student')
    OR (sqlc.arg(tab) = 'questions' AND p.kind = 'question')
    OR (sqlc.arg(tab) = 'projects' AND p.kind = 'project')
    OR (sqlc.arg(tab) = 'ideas' AND p.kind = 'idea')
    OR (sqlc.arg(tab) = 'resources' AND (p.kind = 'resource' OR p.resource_name <> ''))
    OR (sqlc.arg(tab) = 'events' AND p.kind = 'event')
    OR (sqlc.arg(tab) = 'opportunities' AND p.kind = 'vacancy')
    OR (sqlc.arg(tab) = 'my-school' AND (p.school_id = ANY(sqlc.arg(my_schools)::bigint[]) OR p.author_school_id = ANY(sqlc.arg(my_schools)::bigint[])))
    -- The viewer's own posts as themself, not as a school they run.
    OR (sqlc.arg(tab) = 'mine' AND p.author_id = sqlc.arg(viewer) AND p.author_school_id IS NULL)
  )
ORDER BY p.created_at DESC, p.id DESC
LIMIT sqlc.arg(page_limit);

-- name: CreateAnswer :one
INSERT INTO net_answers (post_id, learner_id, body) VALUES ($1, $2, $3)
ON CONFLICT (post_id, learner_id) DO NOTHING
RETURNING id;

-- name: AnswersFor :many
-- A question's answers, oldest first, with each learner's display name (never their contact details).
SELECT a.id, a.learner_id, u.full_name AS learner_name, a.body, a.helpful, a.feedback, a.feedback_at, a.created_at, a.feedback_draft
FROM net_answers a JOIN accounts_user u ON u.id = a.learner_id
WHERE a.post_id = $1
ORDER BY a.created_at, a.id
LIMIT 200;

-- name: AnswerPost :one
SELECT a.post_id, p.author_id, a.learner_id FROM net_answers a JOIN net_posts p ON p.id = a.post_id WHERE a.id = $1;

-- name: SetFeedback :exec
UPDATE net_answers SET feedback = $2, helpful = $3, feedback_at = now(), feedback_draft = '' WHERE id = $1;

-- name: AddReaction :exec
INSERT INTO net_reactions (post_id, user_id, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING;

-- name: RemoveReaction :exec
DELETE FROM net_reactions WHERE post_id = $1 AND user_id = $2 AND kind = $3;

-- name: AddComment :one
INSERT INTO net_comments (post_id, user_id, body, status) VALUES ($1, $2, $3, $4) RETURNING id;

-- name: CommentsFor :many
-- Published comments, and the viewer's own while they wait for a moderator.
SELECT c.id, c.user_id, u.full_name AS author_name, u.role AS author_role, c.body, c.status, c.created_at
FROM net_comments c JOIN accounts_user u ON u.id = c.user_id
WHERE c.post_id = $1 AND (c.status = 'published' OR (c.status = 'pending' AND c.user_id = $2))
ORDER BY c.created_at, c.id
LIMIT 200;

-- name: AddReport :exec
INSERT INTO net_reports (post_id, reporter_id, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING;

-- name: ModerationQueue :many
-- Learners' posts waiting for a moderator and reported posts, for the schools the moderator leads (or
-- every school, for Maple's own moderators).
SELECT p.id, p.kind, p.body, p.status, p.created_at, u.full_name AS author_name, u.role AS author_role,
       (SELECT count(*) FROM net_reports r WHERE r.post_id = p.id AND r.status = 'open')::int AS reports,
       COALESCE((SELECT string_agg(DISTINCT r.reason, '; ') FROM net_reports r WHERE r.post_id = p.id AND r.status = 'open'), '')::text AS reasons
FROM net_posts p JOIN accounts_user u ON u.id = p.author_id
WHERE (p.status = 'pending' OR EXISTS (SELECT 1 FROM net_reports r WHERE r.post_id = p.id AND r.status = 'open'))
  AND p.status <> 'removed'
  AND (sqlc.arg(everyone)::boolean
       OR p.school_id = ANY(sqlc.arg(schools)::bigint[])
       OR p.author_school_id = ANY(sqlc.arg(schools)::bigint[])
       OR p.class_id IN (SELECT id FROM classes_class WHERE institution_id = ANY(sqlc.arg(schools)::bigint[])))
ORDER BY p.created_at
LIMIT 100;

-- name: PostPlace :one
-- The school a post belongs to, for deciding who moderates it.
SELECT COALESCE(p.school_id, p.author_school_id, c.institution_id, 0)::bigint AS school_id
FROM net_posts p LEFT JOIN classes_class c ON c.id = p.class_id
WHERE p.id = $1;

-- name: Moderate :exec
UPDATE net_posts SET status = $2 WHERE id = $1;

-- name: CloseReports :exec
UPDATE net_reports SET status = 'closed' WHERE post_id = $1 AND status = 'open';

-- name: Follow :exec
INSERT INTO net_follows (user_id, school_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: Unfollow :exec
DELETE FROM net_follows WHERE user_id = $1 AND school_id = $2;

-- name: QuestionClass :one
-- The class a question went to, as its review names it ('' for a question to a whole level).
SELECT COALESCE((SELECT c.title FROM classes_class c WHERE c.id = sqlc.narg(class_id)), '')::text AS title;

-- name: QuestionAudience :many
-- The learners a question went to that its teacher answers for: its class's, its school level's, or, for a
-- question to all of Maple at a level, the asking teacher's own learners at that level.
SELECT DISTINCT e.student_id FROM classes_classenrollment e JOIN classes_class c ON c.id = e.enrolled_class_id
WHERE e.status = 'active' AND (
  (sqlc.arg(scope)::text = 'class' AND c.id = sqlc.narg(class_id))
  OR (sqlc.arg(scope)::text = 'school_level' AND c.institution_id = sqlc.narg(school_id) AND c.class_level_id = sqlc.narg(level_id))
  OR (sqlc.arg(scope)::text = 'maple_level' AND c.teacher_id = sqlc.arg(teacher_id) AND c.class_level_id = sqlc.narg(level_id)))
ORDER BY e.student_id;

-- name: SetHelpful :exec
UPDATE net_answers SET helpful = $2 WHERE id = $1;

-- name: EditQuestion :exec
UPDATE net_posts SET title = sqlc.arg(title), body = sqlc.arg(body), due_at = sqlc.narg(due_at), key_concepts = sqlc.arg(key_concepts)::text[],
  closed_at = CASE WHEN NOT sqlc.arg(closed)::boolean THEN NULL ELSE COALESCE(closed_at, now()) END
WHERE id = sqlc.arg(id);

-- name: MarkReminded :one
-- Stamps a reminder unless one went out in the last hour; no row means it is too soon.
UPDATE net_posts SET reminded_at = now() WHERE id = $1 AND (reminded_at IS NULL OR reminded_at < now() - interval '1 hour')
RETURNING reminded_at;

-- name: SetFeedbackDraft :exec
UPDATE net_answers SET feedback_draft = $2 WHERE id = $1;

-- name: FeedbackFilesFor :many
-- The voice notes and files sent with the feedback on these answers, in the order the teacher added them.
SELECT f.answer_id, f.media_id, f.kind, f.name, f.duration_ms, m.content_type
FROM net_feedback_files f JOIN media_files m ON m.id = f.media_id
WHERE f.answer_id = ANY(sqlc.arg(answers)::bigint[])
ORDER BY f.answer_id, f.position;

-- name: ClearFeedbackFiles :exec
DELETE FROM net_feedback_files WHERE answer_id = $1;

-- name: AddFeedbackFile :exec
INSERT INTO net_feedback_files (answer_id, media_id, kind, name, duration_ms, position)
VALUES ($1, $2, $3, $4, sqlc.narg(duration_ms), $5);

-- name: MediaKind :one
-- Whose an upload is and what it is, to check it before it goes with something.
SELECT owner_id, content_type FROM media_files WHERE id = $1;

-- name: LockPostWriter :one
SELECT author_id, status FROM net_posts WHERE id = $1 FOR UPDATE;
