-- name: SaveActivityVideo :exec
INSERT INTO activity_videos (activity_id, item_id, title, from_minute, to_minute)
VALUES (sqlc.arg(activity_id), sqlc.arg(item_id)::text::uuid, sqlc.arg(title), sqlc.narg(from_minute), sqlc.narg(to_minute))
ON CONFLICT (activity_id) DO UPDATE SET item_id = EXCLUDED.item_id, title = EXCLUDED.title, from_minute = EXCLUDED.from_minute,
    to_minute = EXCLUDED.to_minute;

-- name: RemoveActivityVideo :exec
DELETE FROM activity_videos WHERE activity_id = sqlc.arg(activity_id);

-- name: ActivityVideo :one
-- What a video-based activity is on. item_id is '' once the video has left the library.
SELECT COALESCE(i.id::text, '')::text AS item_id, v.title, v.from_minute, v.to_minute
FROM activity_videos v
LEFT JOIN resources_contentitem i ON i.id = v.item_id AND i.publication_status = 'published' AND i.archived_at IS NULL
WHERE v.activity_id = sqlc.arg(activity_id);

-- name: ActivityFormatOf :one
SELECT format FROM learning_activities WHERE id = sqlc.arg(id);
