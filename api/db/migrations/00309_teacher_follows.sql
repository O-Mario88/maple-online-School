-- +goose Up
-- Following a teacher from their public page (/@handle), as its design's Follow button does: a signed-in person
-- follows a teacher once, and can stop. A teacher can't follow themselves. Both go with their accounts.
CREATE TABLE teacher_follows (
    follower_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    teacher_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (follower_id, teacher_id),
    CHECK (follower_id <> teacher_id)
);
CREATE INDEX teacher_follows_teacher ON teacher_follows (teacher_id);

-- +goose Down
DROP TABLE teacher_follows;
