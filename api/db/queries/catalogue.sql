-- The public catalogue Explore lists (internal/catalogue).

-- name: CatalogueItems :many
-- Published items, most popular first, with their rating and review count counted from reviews.
SELECT i.id, i.slug, i.kind, i.title, i.board, i.country, i.level, i.subject, i.teacher_name,
       i.teacher_photo_asset, i.photo_asset, i.meta, i.tint, i.price_ugx, i.was_ugx, i.popularity,
       COALESCE(round(avg(r.rating), 1), 0)::float8 AS rating,
       count(r.rating)::bigint AS reviews
FROM catalogue_items i
LEFT JOIN catalogue_reviews r ON r.item_id = i.id
WHERE i.published
GROUP BY i.id
ORDER BY i.popularity DESC, i.id
LIMIT 500;
