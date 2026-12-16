-- +goose Up
-- What the learner's Digital Library shows beyond its items (mobile/src/app/(app)/learn/library/index.tsx): the views,
-- likes, comments and rating an item brought from before Maple's records, the books a reader keeps in My Books, and
-- the resources a subject's catalogue held before them.

-- An item's figures from before Maple's records. Maple adds the views it records (resources_contentengagement).
CREATE TABLE library_item_brought_forward (
    item_id     uuid         PRIMARY KEY REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    views       int          NOT NULL DEFAULT 0 CHECK (views >= 0),
    -- Of those views, the ones this calendar month: what "Popular This Month" ranks by.
    month_views int          NOT NULL DEFAULT 0 CHECK (month_views BETWEEN 0 AND views),
    likes       int          NOT NULL DEFAULT 0 CHECK (likes >= 0),
    comments    int          NOT NULL DEFAULT 0 CHECK (comments >= 0),
    rating      numeric(2,1) CHECK (rating BETWEEN 1 AND 5)
);

-- The books a reader added to My Books.
CREATE TABLE library_saved (
    user_id  bigint      NOT NULL REFERENCES accounts_user (id) ON DELETE CASCADE,
    item_id  uuid        NOT NULL REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, item_id)
);
CREATE INDEX library_saved_item ON library_saved (item_id);

-- A subject's resources from before Maple's records, and where the library lists the subject.
CREATE TABLE library_subject_brought_forward (
    subject_id bigint PRIMARY KEY REFERENCES curriculum_subject (id) ON DELETE CASCADE,
    resources  int    NOT NULL CHECK (resources >= 0),
    position   int    NOT NULL CHECK (position >= 0)
);

-- +goose Down
DROP TABLE library_subject_brought_forward;
DROP TABLE library_saved;
DROP TABLE library_item_brought_forward;
