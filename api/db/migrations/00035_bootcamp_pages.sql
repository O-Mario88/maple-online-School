-- +goose Up
-- A bootcamp's public page (/live/:slug, internal/bootcamps): what Maple writes about a live class (its
-- summary, what it covers, what's included, who it's for, its picture) and how many seats it has. Seats
-- booked are counted from enrolments, its time from its sessions and its teacher from their account and
-- storefront. Enrolment stops when the seats are taken.
CREATE TABLE bootcamp_pages (
    bootcamp_id  bigint PRIMARY KEY REFERENCES bootcamps(id) ON DELETE CASCADE,
    badge        text   NOT NULL DEFAULT '',
    -- The end of the title the page draws in the accent colour.
    title_accent text   NOT NULL DEFAULT '',
    sub          text   NOT NULL DEFAULT '',
    photo_asset  text   REFERENCES site_assets(key),
    level_title  text   NOT NULL DEFAULT '',
    level_detail text   NOT NULL DEFAULT '',
    was_minor    bigint CHECK (was_minor > 0),
    capacity     integer CHECK (capacity > 0),
    access       text   NOT NULL DEFAULT '',
    -- [{"label", "short", "icon"}]
    perks        jsonb  NOT NULL DEFAULT '[]',
    -- [{"title", "detail", "icon", "tone"}], tone one of blue, green, red, orange
    features     jsonb  NOT NULL DEFAULT '[]',
    about        text   NOT NULL DEFAULT '',
    about_points text[] NOT NULL DEFAULT '{}',
    for_who      text   NOT NULL DEFAULT '',
    -- [{"title", "detail", "icon", "tone", "minutes"}]
    syllabus     jsonb  NOT NULL DEFAULT '[]',
    updated_at   timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE bootcamp_pages;
