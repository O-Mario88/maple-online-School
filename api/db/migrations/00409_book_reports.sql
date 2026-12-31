-- +goose Up
-- Book reports (audit of 24 December 2026, F-28). A book report is an Activity of Integration set as one, so it is handed
-- in, returned, revised and marked with the rest. This says which book it is on, which pages, and why they are read.
CREATE TABLE activity_readings (
    activity_id bigint PRIMARY KEY REFERENCES learning_activities(id) ON DELETE CASCADE,
    -- The book, null once it is gone from the library; title is what it was called.
    item_id     uuid REFERENCES resources_contentitem(id) ON DELETE SET NULL,
    title       text NOT NULL,
    -- The sha256 of the file the page numbers were chosen from; '' for a book Maple holds no file of.
    edition     text NOT NULL DEFAULT '' CHECK (length(edition) <= 64),
    chapter     text NOT NULL DEFAULT '',
    from_page   integer CHECK (from_page >= 1),
    to_page     integer CHECK (to_page >= from_page),
    purpose     text NOT NULL CHECK (purpose <> ''),
    approach    text NOT NULL CHECK (approach IN ('information', 'story', 'textbook', 'first_reader')),
    CHECK ((from_page IS NULL) = (to_page IS NULL)),
    CHECK (from_page IS NOT NULL OR chapter <> '')
);
CREATE INDEX activity_readings_item ON activity_readings (item_id);

-- What a criterion of a book report scores, each apart from the others; '' for every other activity.
ALTER TABLE assessment_rubric_criteria ADD COLUMN aspect text NOT NULL DEFAULT ''
    CHECK (aspect IN ('', 'understanding', 'evidence', 'reasoning', 'application', 'writing'));

-- +goose Down
ALTER TABLE assessment_rubric_criteria DROP COLUMN aspect;
DROP TABLE activity_readings;
