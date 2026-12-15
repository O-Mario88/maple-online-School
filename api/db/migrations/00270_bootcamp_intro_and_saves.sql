-- +goose Up
-- A bootcamp page's introduction video, the seats taken before Maple kept its own enrolment records (brought
-- forward, so the page can show its true count), and the bootcamps people have saved with the heart on its page.
ALTER TABLE bootcamp_pages
    ADD COLUMN intro_url     text NOT NULL DEFAULT '',
    ADD COLUMN intro_seconds int  NOT NULL DEFAULT 0 CHECK (intro_seconds >= 0),
    ADD COLUMN booked_before int  NOT NULL DEFAULT 0 CHECK (booked_before >= 0);

CREATE TABLE bootcamp_saves (
    user_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    bootcamp_id bigint      NOT NULL REFERENCES bootcamps(id) ON DELETE CASCADE,
    saved_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, bootcamp_id)
);

-- +goose Down
DROP TABLE bootcamp_saves;
ALTER TABLE bootcamp_pages DROP COLUMN booked_before, DROP COLUMN intro_seconds, DROP COLUMN intro_url;
