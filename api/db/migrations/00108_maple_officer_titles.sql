-- +goose Up
-- The titles of Maple's officers (CFO, CEO). Where Maple Command names an admin as an approver, it writes their title
-- after their name, as in "Samuel Mugisha (CFO)".
CREATE TABLE maple_officer_titles (
    user_id bigint PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    title   text   NOT NULL CHECK (char_length(title) BETWEEN 1 AND 40)
);

-- +goose Down
DROP TABLE IF EXISTS maple_officer_titles;
