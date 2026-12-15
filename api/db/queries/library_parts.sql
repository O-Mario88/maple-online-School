-- A Maple book chapter's confirmed parts and a teacher's guide's learner's book (docs/curriculum-ncdc.md, N6b).

-- name: ItemParts :many
SELECT item_id::text AS item_id, parts, COALESCE(companion_item_id::text, '')::text AS companion
FROM library_item_parts
WHERE item_id = ANY(sqlc.arg(item_ids)::uuid[]);

-- name: SaveItemParts :exec
INSERT INTO library_item_parts (item_id, parts, companion_item_id, confirmed_by)
VALUES (sqlc.arg(item_id), sqlc.arg(parts)::text[], sqlc.narg(companion_item_id), sqlc.arg(confirmed_by))
ON CONFLICT (item_id) DO UPDATE SET
    parts = EXCLUDED.parts, companion_item_id = EXCLUDED.companion_item_id,
    confirmed_by = EXCLUDED.confirmed_by, confirmed_at = now()
WHERE library_item_parts.parts IS DISTINCT FROM EXCLUDED.parts
   OR library_item_parts.companion_item_id IS DISTINCT FROM EXCLUDED.companion_item_id;

-- name: ClearItemParts :exec
DELETE FROM library_item_parts WHERE item_id = $1;

-- name: CompanionBookFits :one
-- Whether an item is a learner's book a teacher's guide can go with: a textbook for all of Maple, not archived.
SELECT EXISTS (SELECT 1 FROM resources_contentitem
               WHERE id = $1 AND content_type = 'textbook' AND visibility_scope = 'global' AND archived_at IS NULL);
