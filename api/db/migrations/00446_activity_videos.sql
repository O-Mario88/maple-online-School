-- +goose Up
-- The video a video-based activity is on, and the minutes to watch; without them, all of it (acceptance audit of 25
-- December 2026, A96). A book report keeps its book in activity_readings.
CREATE TABLE activity_videos (
    activity_id bigint PRIMARY KEY REFERENCES learning_activities(id) ON DELETE CASCADE,
    -- The video, null once it is gone from the library; title is what it was called.
    item_id     uuid REFERENCES resources_contentitem(id) ON DELETE SET NULL,
    title       text NOT NULL,
    from_minute integer CHECK (from_minute >= 0),
    to_minute   integer CHECK (to_minute > from_minute),
    CHECK ((from_minute IS NULL) = (to_minute IS NULL))
);
CREATE INDEX activity_videos_item ON activity_videos (item_id);

-- +goose Down
DROP TABLE activity_videos;
