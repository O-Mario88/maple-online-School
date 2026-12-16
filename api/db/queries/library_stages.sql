-- Maple's books in their four review stages (docs/curriculum-ncdc.md, N6c).

-- name: BookStages :many
SELECT item_id::text AS item_id, stage FROM library_book_stages WHERE item_id = ANY(sqlc.arg(item_ids)::uuid[]);

-- name: SetBookStage :exec
INSERT INTO library_book_stages (item_id, stage) VALUES (sqlc.arg(item_id), sqlc.arg(stage))
ON CONFLICT (item_id) DO UPDATE SET stage = EXCLUDED.stage, since = now()
WHERE library_book_stages.stage <> EXCLUDED.stage;

-- name: ClearBookStage :exec
DELETE FROM library_book_stages WHERE item_id = $1;

-- name: StageReviews :many
-- Every staged decision on the books, oldest first, with who decided.
SELECT r.item_id::text AS item_id, COALESCE(r.reviewer_id, 0)::bigint AS reviewer_id, r.reviewed_as, r.decision, r.checks,
       r.note, r.reviewed_at, r.stage::text AS stage, r.score_conformity, r.score_content,
       COALESCE(NULLIF(u.full_name, ''), u.email, '')::text AS reviewer_name
FROM library_item_reviews r LEFT JOIN accounts_user u ON u.id = r.reviewer_id
WHERE r.item_id = ANY(sqlc.arg(item_ids)::uuid[]) AND r.stage IS NOT NULL
ORDER BY r.item_id, r.id;
