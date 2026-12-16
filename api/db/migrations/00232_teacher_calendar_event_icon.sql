-- +goose Up
-- A calendar event keeps the icon it was saved with (the calendar design draws a meeting with people and a
-- Q&A with the live icon, though both are Instant Help); empty means the category's own icon.
ALTER TABLE teacher_calendar_events
    ADD COLUMN icon text NOT NULL DEFAULT '' CHECK (icon ~ '^[A-Za-z]{0,30}$');

-- +goose Down
ALTER TABLE teacher_calendar_events DROP COLUMN icon;
