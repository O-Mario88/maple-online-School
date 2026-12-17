-- +goose Up
-- The teacher's review of a question's answers (Q&A with Learners): the key concepts Maple counts in the
-- answers, the question's banner picture, when the teacher closed it, when they last reminded learners who
-- haven't answered, and the feedback they have started writing on an answer but not sent.
ALTER TABLE net_posts
    ADD COLUMN key_concepts text[] NOT NULL DEFAULT '{}' CHECK (cardinality(key_concepts) <= 6),
    ADD COLUMN banner_media uuid REFERENCES media_files(id),
    ADD COLUMN closed_at    timestamptz,
    ADD COLUMN reminded_at  timestamptz;
ALTER TABLE net_answers
    ADD COLUMN feedback_draft text NOT NULL DEFAULT '' CHECK (length(feedback_draft) <= 2000);

-- +goose Down
ALTER TABLE net_answers DROP COLUMN feedback_draft;
ALTER TABLE net_posts DROP COLUMN reminded_at, DROP COLUMN closed_at, DROP COLUMN banner_media, DROP COLUMN key_concepts;
