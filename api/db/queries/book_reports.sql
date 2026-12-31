-- name: ReadingBook :one
-- The title of a library item with the edition and pages of the file Maple holds of it: '' and 0 where it holds none, and
-- 0 where the pages can't be told.
SELECT i.title::text AS title, COALESCE(f.sha256, '')::text AS edition, COALESCE(f.page_count, 0)::int AS pages
FROM resources_contentitem i LEFT JOIN library_files f ON f.item_id = i.id
WHERE i.id = sqlc.arg(item_id)::text::uuid;

-- name: SaveActivityReading :exec
INSERT INTO activity_readings (activity_id, item_id, title, edition, chapter, from_page, to_page, purpose, approach)
VALUES (sqlc.arg(activity_id), sqlc.arg(item_id)::text::uuid, sqlc.arg(title), sqlc.arg(edition), sqlc.arg(chapter), sqlc.narg(from_page),
    sqlc.narg(to_page), sqlc.arg(purpose), sqlc.arg(approach))
ON CONFLICT (activity_id) DO UPDATE SET item_id = EXCLUDED.item_id, title = EXCLUDED.title, edition = EXCLUDED.edition,
    chapter = EXCLUDED.chapter, from_page = EXCLUDED.from_page, to_page = EXCLUDED.to_page, purpose = EXCLUDED.purpose,
    approach = EXCLUDED.approach;

-- name: RemoveActivityReading :exec
DELETE FROM activity_readings WHERE activity_id = sqlc.arg(activity_id);

-- name: ActivityReading :one
-- What a book report is on. item_id is '' once the book has left the library.
SELECT COALESCE(i.id::text, '')::text AS item_id, COALESCE(i.content_type, '')::text AS content_type, r.title, r.edition, r.chapter,
       r.from_page, r.to_page, r.purpose, r.approach,
       (r.edition <> '' AND i.id IS NOT NULL AND f.sha256 IS DISTINCT FROM r.edition)::bool AS edition_changed
FROM activity_readings r
LEFT JOIN resources_contentitem i ON i.id = r.item_id AND i.publication_status = 'published' AND i.archived_at IS NULL
LEFT JOIN library_files f ON f.item_id = i.id
WHERE r.activity_id = sqlc.arg(activity_id);

-- name: ReadingPagesSeen :one
-- How many of the pages set the learner stayed on long enough to have read them.
SELECT count(*)::int FROM library_page_reads
WHERE student_id = sqlc.arg(student_id) AND item_id = sqlc.arg(item_id)::text::uuid AND edition = sqlc.arg(edition)
  AND page BETWEEN sqlc.arg(from_page)::int AND sqlc.arg(to_page)::int AND seconds >= sqlc.arg(least)::int;
