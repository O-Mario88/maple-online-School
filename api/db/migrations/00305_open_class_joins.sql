-- +goose Up
-- Who joined an open class's room, once each: Explore shows a class under way with how many are watching.
CREATE TABLE open_class_joins (
    class_id   bigint NOT NULL REFERENCES open_classes(id) ON DELETE CASCADE,
    learner_id bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    joined_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (class_id, learner_id)
);
CREATE INDEX open_class_joins_learner ON open_class_joins (learner_id);

-- +goose Down
DROP TABLE open_class_joins;
