-- +goose Up
-- The exam simulator (/learn/paper) as its design names and lays out a paper: the curriculum and class it sits
-- under ("Uganda NCDC", "S4"), all of its sections even where only one is practised here, the teacher who filmed
-- its walkthroughs and the video's still, and each question's walkthrough. A learner's unfinished attempt also
-- keeps where they were, what they flagged and how long they had left, so they pick the sitting up there.
ALTER TABLE practice_papers
    ADD COLUMN curriculum   text  NOT NULL DEFAULT '' CHECK (length(curriculum) <= 60),
    ADD COLUMN class_level  text  NOT NULL DEFAULT '' CHECK (length(class_level) <= 20),
    -- [{"key", "title", "questions", "marks"}]; empty is the one practised section.
    ADD COLUMN sections     jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(sections) = 'array'),
    ADD COLUMN teacher_name text  NOT NULL DEFAULT '' CHECK (length(teacher_name) <= 80),
    ADD COLUMN video_asset  text  REFERENCES site_assets(key);

-- {"seconds", "caption", "board"}: the walkthrough's length, its opening caption, and whether the filmed board
-- shows the worked steps.
ALTER TABLE practice_questions
    ADD COLUMN walkthrough jsonb CHECK (walkthrough IS NULL OR jsonb_typeof(walkthrough) = 'object');

ALTER TABLE practice_attempts
    ADD COLUMN current      integer   CHECK (current IS NULL OR current >= 1),
    ADD COLUMN flagged      integer[] NOT NULL DEFAULT '{}',
    ADD COLUMN seconds_left integer   CHECK (seconds_left IS NULL OR seconds_left >= 0);

-- +goose Down
ALTER TABLE practice_attempts DROP COLUMN seconds_left, DROP COLUMN flagged, DROP COLUMN current;
ALTER TABLE practice_questions DROP COLUMN walkthrough;
ALTER TABLE practice_papers DROP COLUMN video_asset, DROP COLUMN teacher_name, DROP COLUMN sections,
    DROP COLUMN class_level, DROP COLUMN curriculum;
