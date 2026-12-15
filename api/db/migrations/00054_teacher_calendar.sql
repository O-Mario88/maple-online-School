-- +goose Up
-- Teacher calendar settings (Instant Help availability, timezone, slot length, working hours, buffer)
-- and teacher-managed calendar events (classes, tutoring blocks, tasks, content creation, instant help).

CREATE TABLE teacher_calendar_settings (
    user_id         bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    available_now   boolean     NOT NULL DEFAULT true,
    timezone        text        NOT NULL DEFAULT 'Africa/Kampala (EAT)' CHECK (length(trim(timezone)) BETWEEN 1 AND 80),
    session_minutes int         NOT NULL DEFAULT 15 CHECK (session_minutes BETWEEN 5 AND 120),
    daily_hours     text        NOT NULL DEFAULT '8:00 AM – 8:00 PM' CHECK (length(trim(daily_hours)) BETWEEN 1 AND 60),
    buffer_minutes  int         NOT NULL DEFAULT 5 CHECK (buffer_minutes BETWEEN 0 AND 60),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE teacher_calendar_events (
    id               bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id          bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title            text        NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
    subtitle         text        NOT NULL DEFAULT '' CHECK (length(subtitle) <= 160),
    category         text        NOT NULL CHECK (category IN ('school', 'tutoring', 'instant', 'tasks', 'content', 'external')),
    starts_at        timestamptz NOT NULL,
    duration_minutes int         NOT NULL CHECK (duration_minutes BETWEEN 15 AND 480),
    weekly           boolean     NOT NULL DEFAULT false,
    meeting_link     text        NOT NULL DEFAULT '' CHECK (length(meeting_link) <= 300),
    created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX teacher_calendar_events_user_start ON teacher_calendar_events (user_id, starts_at);

-- +goose Down
DROP TABLE teacher_calendar_events;
DROP TABLE teacher_calendar_settings;
