-- +goose Up
-- The public site's content and images, served by the API (internal/site) so Maple can change the
-- homepage without an app release. The figures it shows are counted from the database, not stored.

-- Images for public pages, by key ("home/hero.png"); served at /api/v1/site/assets/{key}.
CREATE TABLE site_assets (
    key          text PRIMARY KEY CHECK (key ~ '^[a-z0-9][a-z0-9/_.-]{0,159}$' AND key !~ '\.\.'),
    content_type text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp')),
    bytes        bytea NOT NULL,
    updated_at   timestamptz NOT NULL DEFAULT now()
);

-- A page's content as JSON ("home"); images are named by site_assets key.
CREATE TABLE site_content (
    key        text PRIMARY KEY,
    body       jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- What the homepage's live class cards show: the class's photo and its host's, its curriculum and level.
ALTER TABLE open_classes
    ADD COLUMN photo_asset      text REFERENCES site_assets(key),
    ADD COLUMN host_photo_asset text REFERENCES site_assets(key),
    ADD COLUMN board            text NOT NULL DEFAULT '',
    ADD COLUMN level            text NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE open_classes
    DROP COLUMN level,
    DROP COLUMN board,
    DROP COLUMN host_photo_asset,
    DROP COLUMN photo_asset;
DROP TABLE site_content;
DROP TABLE site_assets;
