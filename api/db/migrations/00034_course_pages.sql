-- +goose Up
-- A catalogue item's public page (/courses/:slug, internal/catalogue): what Maple writes about a course
-- (its summary, outline, what learners will be able to do, what it includes, its plans and a short sample
-- quiz). Its rating, rating bars and reviews are counted from learners' reviews; its teacher comes from
-- their account and storefront. Nothing here is counted or invented.
CREATE TABLE catalogue_course_pages (
    item_id          bigint PRIMARY KEY REFERENCES catalogue_items(id) ON DELETE CASCADE,
    badge            text   NOT NULL DEFAULT '',
    sub              text   NOT NULL DEFAULT '',
    tags             text[] NOT NULL DEFAULT '{}',
    hours            integer NOT NULL DEFAULT 0 CHECK (hours >= 0),
    trailer_asset    text   REFERENCES site_assets(key),
    trailer_video_url text,
    includes         text[] NOT NULL DEFAULT '{}',
    -- [{"title", "detail", "icon"}]
    features         jsonb  NOT NULL DEFAULT '[]',
    outcomes         jsonb  NOT NULL DEFAULT '[]',
    -- [{"title", "hours", "lesson_count", "lessons": [{"title", "items": [{"title", "kind", "mins"}]}]}]
    outline          jsonb  NOT NULL DEFAULT '[]',
    -- {"minutes": 5, "questions": [{"text", "options": [], "answer": 1, "why"}]}
    sample           jsonb  NOT NULL DEFAULT '{"minutes": 0, "questions": []}',
    -- [{"key", "label", "price_ugx", "was_ugx"}]
    plans            jsonb  NOT NULL DEFAULT '[]',
    updated_at       timestamptz NOT NULL DEFAULT now()
);

-- What a learner wrote with their rating (shown on the course page when there is something written).
ALTER TABLE catalogue_reviews ADD COLUMN comment text NOT NULL DEFAULT '' CHECK (length(comment) <= 1000);

-- +goose Down
ALTER TABLE catalogue_reviews DROP COLUMN comment;
DROP TABLE catalogue_course_pages;
