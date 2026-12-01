-- Open live classes and learners' saves (migration 00017).

-- name: CreateOpenClass :one
INSERT INTO open_classes (title, subject, kind, host_id, host_label, domain, starts_at, minutes, meeting_link)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING id;

-- name: OpenClasses :many
-- Published open classes starting between two instants, with whether the learner saved each.
SELECT o.id, o.title, o.subject, o.kind, o.host_id, COALESCE(u.full_name, o.host_label)::text AS host_name, o.domain,
       o.starts_at, o.minutes, o.board, o.level, o.photo_asset, o.host_photo_asset,
       EXISTS (SELECT 1 FROM open_class_saves v WHERE v.class_id = o.id AND v.learner_id = sqlc.arg(learner)) AS saved,
       (SELECT count(*) FROM open_class_saves v WHERE v.class_id = o.id)::bigint AS learners
FROM open_classes o
LEFT JOIN accounts_user u ON u.id = o.host_id
WHERE o.published AND o.starts_at >= sqlc.arg(from_at)::timestamptz AND o.starts_at < sqlc.arg(to_at)::timestamptz
ORDER BY o.starts_at, o.id
LIMIT 200;

-- name: GetOpenClass :one
SELECT id, title, starts_at, minutes, meeting_link FROM open_classes WHERE id = $1 AND published;

-- name: SaveOpenClass :exec
INSERT INTO open_class_saves (class_id, learner_id) VALUES ($1, $2) ON CONFLICT DO NOTHING;

-- name: UnsaveOpenClass :exec
DELETE FROM open_class_saves WHERE class_id = $1 AND learner_id = $2;

-- name: LearnerInSchool :one
-- Whether a learner is enrolled in an active class at a Maple school (LP-008: open classes are theirs).
SELECT EXISTS (SELECT 1 FROM classes_classenrollment WHERE student_id = $1 AND status = 'active')::boolean;
