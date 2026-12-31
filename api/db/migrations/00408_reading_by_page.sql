-- +goose Up
-- Reading counted by the server (audit of 24 December 2026, F-28). A book Maple holds is read from the time spent on its
-- pages, by the server's clock, never from what the reader's app says of it.

-- How many pages the file has: null until it is first counted, 0 when that can't be told (an encrypted file).
ALTER TABLE library_files ADD COLUMN page_count integer CHECK (page_count >= 0);

-- The seconds a learner spent on each page of one edition of a book; edition is the file's sha256, so a new edition is
-- read afresh.
CREATE TABLE library_page_reads (
    student_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    item_id       uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    edition       text        NOT NULL CHECK (length(edition) BETWEEN 1 AND 64),
    page          integer     NOT NULL CHECK (page > 0),
    seconds       integer     NOT NULL CHECK (seconds >= 0),
    first_read_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (student_id, item_id, edition, page)
);
CREATE INDEX library_page_reads_item ON library_page_reads (item_id);

-- What a finished item rests on: its pages, or the learner's own word (a web page, a video, or anything finished before
-- now). '' until it is finished.
ALTER TABLE resources_contentengagement ADD COLUMN completion_basis text NOT NULL DEFAULT ''
    CHECK (completion_basis IN ('', 'pages', 'said'));
UPDATE resources_contentengagement SET completion_basis = 'said' WHERE is_completed;

-- +goose Down
ALTER TABLE resources_contentengagement DROP COLUMN completion_basis;
DROP TABLE library_page_reads;
ALTER TABLE library_files DROP COLUMN page_count;
