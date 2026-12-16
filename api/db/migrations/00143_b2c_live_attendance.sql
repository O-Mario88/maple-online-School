-- +goose Up
-- Live classes joined by learners paying for their own plan (B2C), once per class. Month-end settlement weighs
-- each teacher's share of the live pool by these (Edwin's ledger spec, section 4; phase 23e). School learners and
-- learners in their free month are left out.
CREATE TABLE b2c_live_attendance (
    user_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    kind      text        NOT NULL CHECK (kind IN ('session', 'open')),
    class_id  bigint      NOT NULL,
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, kind, class_id)
);
CREATE INDEX b2c_live_attendance_joined ON b2c_live_attendance (joined_at);

-- +goose Down
DROP TABLE b2c_live_attendance;
