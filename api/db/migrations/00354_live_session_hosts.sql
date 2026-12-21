-- +goose Up
-- When a class's teacher came into its live lesson (Edwin, 21 Dec 2026: the school's Lessons page follows whether
-- teachers hold the lessons they scheduled, and on time). Maple writes it as the teacher opens the room; a Teams
-- meeting's attendance report fills it for a teacher who went straight to Teams, without a time when Teams gives none.
CREATE TABLE live_session_hosts (
    session_id bigint      PRIMARY KEY REFERENCES live_sessions_livesession(id) ON DELETE CASCADE,
    teacher_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    joined_at  timestamptz,
    source     text        NOT NULL CHECK (source IN ('maple', 'teams'))
);
CREATE INDEX live_session_hosts_teacher ON live_session_hosts (teacher_id);

-- +goose Down
DROP TABLE live_session_hosts;
