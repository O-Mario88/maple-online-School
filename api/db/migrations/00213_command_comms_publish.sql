-- +goose Up
-- Maple Command › Communications › Announcements & Broadcasts:
-- stores platform announcements (draft/scheduled/published/archived), multi-channel broadcasts,
-- and reusable broadcast templates. Thumbnail images live in site_assets under comms/ann-thumb-*.png,
-- and headline tab totals live in maple_brought_forward (pages 'announcements' and 'broadcasts').

CREATE TABLE command_announcements (
    id              BIGSERIAL PRIMARY KEY,
    ref_id          TEXT NOT NULL UNIQUE,
    seq_no          INT NOT NULL,
    title           TEXT NOT NULL,
    preview         TEXT NOT NULL,
    body            TEXT NOT NULL DEFAULT '',
    audience        TEXT NOT NULL CHECK (audience IN ('Students', 'All Users', 'Parents', 'Teachers')),
    category        TEXT NOT NULL,
    category_icon   TEXT NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('Published', 'Scheduled', 'Draft', 'Archived')),
    date_label      TEXT NOT NULL DEFAULT '—',
    published_at    TEXT NOT NULL DEFAULT '',
    reach           INT,
    engagement      INT,
    clicks          INT,
    priority        TEXT NOT NULL DEFAULT 'Normal' CHECK (priority IN ('High', 'Normal')),
    thumb_key       TEXT NOT NULL,
    attachment_name TEXT NOT NULL DEFAULT '',
    attachment_size TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_command_announcements_created ON command_announcements (created_at DESC, id DESC);

CREATE TABLE command_broadcasts (
    id         BIGSERIAL PRIMARY KEY,
    ref_id     TEXT NOT NULL UNIQUE,
    seq_no     INT NOT NULL,
    title      TEXT NOT NULL,
    preview    TEXT NOT NULL,
    content    TEXT NOT NULL DEFAULT '',
    audience   TEXT NOT NULL CHECK (audience IN ('Students', 'All Users', 'Parents', 'Teachers')),
    channels   TEXT[] NOT NULL,
    status     TEXT NOT NULL CHECK (status IN ('Sent', 'Completed', 'Scheduled', 'Sending', 'Draft', 'Failed')),
    when_label TEXT NOT NULL DEFAULT '—',
    reach      INT,
    open_rate  INT,
    click_rate INT,
    thumb_key  TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_command_broadcasts_created ON command_broadcasts (created_at DESC, id DESC);

CREATE TABLE command_broadcast_templates (
    id         BIGSERIAL PRIMARY KEY,
    title      TEXT NOT NULL UNIQUE,
    content    TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0
);

-- +goose Down
DROP TABLE IF EXISTS command_broadcast_templates;
DROP TABLE IF EXISTS command_broadcasts;
DROP TABLE IF EXISTS command_announcements;
