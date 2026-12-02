-- +goose Up
-- A learner's study preferences from their account page (internal/account): how many minutes a day
-- they aim to study and when they like to study. Curriculum, class and subjects are the account's
-- set-up (account_setups).
CREATE TABLE learner_preferences (
    account_id         bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    daily_goal_minutes integer     NOT NULL CHECK (daily_goal_minutes IN (15, 30, 45, 60)),
    study_time         text        NOT NULL CHECK (study_time IN ('before_school', 'after_school', 'evening', 'weekends')),
    updated_at         timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE learner_preferences;
