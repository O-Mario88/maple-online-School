-- +goose Up
-- Parent Portal › Home Dashboard: per-child weekly overview, subject performance,
-- teacher voice update, upcoming activities, recent work, achievements, reading progress,
-- and cross-school claimable child profile.

CREATE TABLE IF NOT EXISTS parent_home_child_profiles (
    id                       BIGSERIAL PRIMARY KEY,
    parent_user_id           BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    child_key                TEXT NOT NULL,
    is_claimable             BOOLEAN NOT NULL DEFAULT FALSE,
    tab_name                 TEXT NOT NULL,
    tab_grade                TEXT NOT NULL,
    first_name               TEXT NOT NULL,
    full_name                TEXT NOT NULL,
    grade                    TEXT NOT NULL,
    school                   TEXT NOT NULL,
    grade_and_school         TEXT NOT NULL,
    claim_source             TEXT NOT NULL DEFAULT 'Platform Login Claim',
    claim_token              TEXT NOT NULL DEFAULT '',
    admission_no             TEXT NOT NULL DEFAULT '',
    avatar_asset             TEXT NOT NULL DEFAULT '',
    hero_photo_asset         TEXT NOT NULL DEFAULT '',
    status_badge             TEXT NOT NULL DEFAULT 'Active Learner',
    week_range               TEXT NOT NULL DEFAULT '20 – 26 Oct 2026',
    week_summary_title       TEXT NOT NULL DEFAULT '',
    week_summary_body        TEXT NOT NULL DEFAULT '',
    overall_completion       INT NOT NULL DEFAULT 0 CHECK (overall_completion BETWEEN 0 AND 100),
    achievements_count       INT NOT NULL DEFAULT 0,
    weekly_delta             TEXT NOT NULL DEFAULT '+0%',
    teacher_heading          TEXT NOT NULL DEFAULT '',
    teacher_name             TEXT NOT NULL DEFAULT '',
    teacher_role             TEXT NOT NULL DEFAULT '',
    teacher_avatar_asset     TEXT NOT NULL DEFAULT '',
    teacher_duration         TEXT NOT NULL DEFAULT '0:00 / 0:20',
    teacher_quote            TEXT NOT NULL DEFAULT '',
    home_tips_subtitle       TEXT NOT NULL DEFAULT '',
    home_tips_json           JSONB NOT NULL DEFAULT '[]'::jsonb,
    subjects_json            JSONB NOT NULL DEFAULT '[]'::jsonb,
    upcoming_activities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    recent_work_json         JSONB NOT NULL DEFAULT '[]'::jsonb,
    achievements_json        JSONB NOT NULL DEFAULT '[]'::jsonb,
    continue_reading_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    completed_reading_json   JSONB NOT NULL DEFAULT '[]'::jsonb,
    sort_order               INT NOT NULL DEFAULT 0,
    updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (parent_user_id, child_key)
);

CREATE INDEX IF NOT EXISTS parent_home_child_profiles_parent_idx
    ON parent_home_child_profiles (parent_user_id, is_claimable, sort_order, id);

-- +goose Down
DROP TABLE IF EXISTS parent_home_child_profiles;
