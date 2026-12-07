-- +goose Up
-- N6b (docs/curriculum-ncdc.md section 12): a chapter's parts. A learner's book or teacher's guide for all of Maple is
-- submitted with the parts its author confirmed it holds (key words, activities, the Activity of Integration and so
-- on for a learner's book; background, procedure, answers and so on for a teacher's guide), and a teacher's guide
-- names the learner's book it goes with.
CREATE TABLE library_item_parts (
    item_id           uuid        PRIMARY KEY REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    parts             text[]      NOT NULL DEFAULT '{}',
    companion_item_id uuid        REFERENCES resources_contentitem(id) ON DELETE SET NULL,
    confirmed_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    confirmed_at      timestamptz NOT NULL DEFAULT now(),
    CHECK (companion_item_id IS NULL OR companion_item_id <> item_id)
);

-- +goose Down
DROP TABLE library_item_parts;
