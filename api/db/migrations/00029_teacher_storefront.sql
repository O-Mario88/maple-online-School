-- +goose Up
-- A teacher's public storefront (/@handle): what the teacher writes about themselves and the pictures
-- they choose. Their name, tutoring prices, courses, rating, reviews and students taught come from the
-- rest of the database and are counted, never stored here.
CREATE TABLE teacher_storefronts (
    user_id         bigint PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    handle          text NOT NULL UNIQUE CHECK (handle ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
    title           text NOT NULL DEFAULT '',
    banner_asset    text REFERENCES site_assets(key),
    avatar_asset    text REFERENCES site_assets(key),
    intro_video_url text,
    -- Short lists the storefront draws as the teacher wrote them.
    quotes          text[] NOT NULL DEFAULT '{}',
    tags            text[] NOT NULL DEFAULT '{}',
    about           text[] NOT NULL DEFAULT '{}',
    highlights      text[] NOT NULL DEFAULT '{}',
    -- [{"label": "MSc Education", "icon": "school"}] and [{"title", "detail", "icon"}].
    badges          jsonb NOT NULL DEFAULT '[]',
    credentials     jsonb NOT NULL DEFAULT '[]',
    published       boolean NOT NULL DEFAULT true,
    updated_at      timestamptz NOT NULL DEFAULT now()
);

-- A catalogue item's teacher, when it is a Maple teacher with an account (their storefront lists it).
ALTER TABLE catalogue_items ADD COLUMN teacher_id bigint REFERENCES accounts_user(id) ON DELETE SET NULL;

-- +goose Down
ALTER TABLE catalogue_items DROP COLUMN teacher_id;
DROP TABLE teacher_storefronts;
