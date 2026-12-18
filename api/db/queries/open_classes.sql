-- Open live classes and learners' saves (migration 00017).

-- name: CreateOpenClass :one
-- With the curriculum it is for (migration 00289), or for any curriculum.
INSERT INTO open_classes (title, subject, kind, host_id, host_label, domain, starts_at, minutes, meeting_link, curriculum_id,
                          curriculum_neutral)
VALUES (sqlc.arg(title), sqlc.arg(subject), sqlc.arg(kind), sqlc.narg(host_id), sqlc.arg(host_label), sqlc.narg(domain),
        sqlc.arg(starts_at), sqlc.arg(minutes), sqlc.arg(meeting_link), sqlc.narg(curriculum_id), sqlc.arg(curriculum_neutral))
RETURNING id;

-- name: OpenClasses :many
-- Published open classes starting between two instants, with whether the learner saved each. With a curriculum, only
-- its classes and those for any curriculum (0 leaves only the latter); without, all of them (the public homepage).
SELECT o.id, o.title, o.short_title, o.subject, o.kind, o.host_id, COALESCE(u.full_name, o.host_label)::text AS host_name, o.domain,
       o.starts_at, o.minutes, o.board, o.level, o.photo_asset, o.host_photo_asset,
       EXISTS (SELECT 1 FROM open_class_saves v WHERE v.class_id = o.id AND v.learner_id = sqlc.arg(learner)) AS saved,
       (SELECT count(*) FROM open_class_saves v WHERE v.class_id = o.id)::bigint AS learners,
       (SELECT count(*) FROM open_class_joins j WHERE j.class_id = o.id)::bigint AS watching
FROM open_classes o
LEFT JOIN accounts_user u ON u.id = o.host_id
WHERE o.published AND o.starts_at >= sqlc.arg(from_at)::timestamptz AND o.starts_at < sqlc.arg(to_at)::timestamptz
  AND (sqlc.narg(curriculum_id)::bigint IS NULL OR o.curriculum_neutral OR o.curriculum_id = sqlc.narg(curriculum_id))
ORDER BY o.starts_at, o.id
LIMIT 200;

-- name: GetOpenClass :one
-- A published class of the curriculum or for any curriculum.
SELECT id, title, starts_at, minutes, meeting_link FROM open_classes
WHERE id = sqlc.arg(id) AND published AND (curriculum_neutral OR curriculum_id = sqlc.arg(curriculum_id)::bigint);

-- name: SaveOpenClass :exec
INSERT INTO open_class_saves (class_id, learner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: UnsaveOpenClass :exec
DELETE FROM open_class_saves WHERE class_id = $1 AND learner_id = $2;

-- name: LearnerInSchool :one
-- Whether a learner is enrolled in an active class at a Maple school (LP-008: open classes are theirs).
SELECT EXISTS (SELECT 1 FROM classes_classenrollment WHERE student_id = $1 AND status = 'active')::boolean;

-- name: RecordOpenClassJoin :exec
-- A learner let into an open class's room, counted once however often they join.
INSERT INTO open_class_joins (class_id, learner_id) VALUES (sqlc.arg(class_id), sqlc.arg(learner_id))
ON CONFLICT (class_id, learner_id) DO NOTHING;
