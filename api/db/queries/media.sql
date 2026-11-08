-- Uploaded images and profile photos (migration 00014).

-- name: CreateMediaFile :one
INSERT INTO media_files (owner_id, content_type, size_bytes, sha256, storage_key)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, created_at;

-- name: GetMediaFile :one
SELECT id, owner_id, content_type, size_bytes, sha256, storage_key, created_at FROM media_files WHERE id = $1;

-- name: SetProfilePhoto :exec
INSERT INTO profile_photos (user_id, media_id) VALUES ($1, $2)
ON CONFLICT (user_id) DO UPDATE SET media_id = EXCLUDED.media_id, updated_at = now();

-- name: ProfilePhotoMedia :many
-- The photo of each of these people who has one.
SELECT user_id, media_id FROM profile_photos WHERE user_id = ANY(sqlc.arg(user_ids)::bigint[]);
