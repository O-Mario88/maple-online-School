-- Teacher calendar settings and zero-collision events (internal/teachercalendar).

-- name: GetTeacherCalendarSettings :one
SELECT user_id, available_now, timezone, session_minutes, daily_hours, buffer_minutes, updated_at
FROM teacher_calendar_settings
WHERE user_id = $1;

-- name: UpsertTeacherCalendarSettings :one
INSERT INTO teacher_calendar_settings (user_id, available_now, timezone, session_minutes, daily_hours, buffer_minutes, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, now())
ON CONFLICT (user_id) DO UPDATE SET
    available_now   = EXCLUDED.available_now,
    timezone        = EXCLUDED.timezone,
    session_minutes = EXCLUDED.session_minutes,
    daily_hours     = EXCLUDED.daily_hours,
    buffer_minutes  = EXCLUDED.buffer_minutes,
    updated_at      = now()
RETURNING user_id, available_now, timezone, session_minutes, daily_hours, buffer_minutes, updated_at;

-- name: SyncTutorAvailability :exec
-- When the teacher also has a tutor profile, keep Instant Help availability in sync.
UPDATE tutor_profiles SET available = $2 WHERE user_id = $1;

-- name: TeacherTutorMeetingLink :one
SELECT meeting_link FROM tutor_profiles WHERE user_id = $1;

-- name: ListTeacherCalendarEvents :many
-- Non-recurring events falling in [from_at, to_at), plus recurring weekly events created at or before to_at.
SELECT id, user_id, title, subtitle, category, starts_at, duration_minutes, weekly, meeting_link, icon
FROM teacher_calendar_events
WHERE user_id = sqlc.arg(user_id)
  AND (
      (NOT weekly AND starts_at >= sqlc.arg(from_at)::timestamptz AND starts_at < sqlc.arg(to_at)::timestamptz)
      OR (weekly AND starts_at < sqlc.arg(to_at)::timestamptz)
  )
ORDER BY starts_at ASC, id ASC;

-- name: ListTeacherRecurringEvents :many
SELECT id, title, subtitle, category, starts_at, duration_minutes, meeting_link
FROM teacher_calendar_events
WHERE user_id = $1 AND weekly
ORDER BY EXTRACT(ISODOW FROM starts_at AT TIME ZONE 'Africa/Kampala'), (starts_at AT TIME ZONE 'Africa/Kampala')::time, id;

-- name: CreateTeacherCalendarEvent :one
INSERT INTO teacher_calendar_events (user_id, title, subtitle, category, starts_at, duration_minutes, weekly, meeting_link, icon)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING id, user_id, title, subtitle, category, starts_at, duration_minutes, weekly, meeting_link, icon;

-- name: DeleteTeacherCalendarEvent :execrows
DELETE FROM teacher_calendar_events WHERE id = $1 AND user_id = $2;
