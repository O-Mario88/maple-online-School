-- +goose Up
-- The public catalogue Explore lists (internal/catalogue): what Maple offers, with the pictures, prices
-- and ranking Maple sets. Ratings and review counts are counted from learners' reviews, never stored.
CREATE TABLE catalogue_items (
    id                  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug                text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
    kind                text NOT NULL CHECK (kind IN ('course', 'live', 'paper', 'bootcamp', 'short')),
    title               text NOT NULL CHECK (title <> ''),
    board               text NOT NULL DEFAULT '',
    country             text NOT NULL DEFAULT '',
    level               text NOT NULL DEFAULT '',
    subject             text NOT NULL DEFAULT '',
    teacher_name        text NOT NULL DEFAULT '',
    teacher_photo_asset text REFERENCES site_assets(key),
    photo_asset         text REFERENCES site_assets(key),
    -- The line under the title ("UNEB • S4–S6").
    meta                text NOT NULL DEFAULT '',
    -- The card's colour behind its picture, a hex colour.
    tint                text NOT NULL DEFAULT '#2D4A6E' CHECK (tint ~ '^#[0-9A-Fa-f]{6}$'),
    price_ugx           bigint NOT NULL DEFAULT 0 CHECK (price_ugx >= 0),
    was_ugx             bigint CHECK (was_ugx > 0),
    -- Maple's ranking for "Popularity": higher comes first.
    popularity          integer NOT NULL DEFAULT 0,
    published           boolean NOT NULL DEFAULT true,
    created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX catalogue_items_listed ON catalogue_items (popularity DESC, id) WHERE published;

-- A learner's rating of a catalogue item, once each.
CREATE TABLE catalogue_reviews (
    item_id    bigint NOT NULL REFERENCES catalogue_items(id) ON DELETE CASCADE,
    learner_id bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    rating     smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (item_id, learner_id)
);

-- +goose Down
DROP TABLE catalogue_reviews;
DROP TABLE catalogue_items;
