-- +goose Up
-- Online now on a teacher's page (Edwin, 18 Dec 2026): only while the teacher has Maple open. The app reports
-- every 30 seconds while it is open and in front; leaving (the app goes to the background, or sign-out) removes
-- the row. Someone is online while their last report is under 75 seconds old.
CREATE TABLE user_presence (
    user_id bigint PRIMARY KEY REFERENCES accounts_user (id) ON DELETE CASCADE,
    seen_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE user_presence;
