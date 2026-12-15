-- +goose Up
-- What a learner's course page (/learn/course) shows beyond the class's topics and lessons:
--   * the class's description and the day it ends;
--   * the teacher's guide to each of its topics (modules): a description, the generic skills it builds and
--     its icon (one of the app's icons, in a tile colour);
--   * each lesson's kind (a video lesson or a practice of so many questions) and the learning domain it serves;
--   * the study squad of the class's cohort;
--   * the achievements a learner earns in a class, with their icon.
ALTER TABLE classes_class ADD COLUMN description text NOT NULL DEFAULT '', ADD COLUMN ends_on date;

CREATE TABLE class_topic_guides (
    class_id    bigint NOT NULL REFERENCES classes_class(id) ON DELETE CASCADE,
    topic_id    bigint NOT NULL REFERENCES curriculum_topic(id) ON DELETE CASCADE,
    description text   NOT NULL DEFAULT '',
    skills      text[] NOT NULL DEFAULT '{}'
        CHECK (skills <@ ARRAY['critical', 'creativity', 'communication', 'cooperation', 'computation']::text[]),
    icon        text,
    icon_tone   text CHECK (icon_tone IN ('blue', 'green', 'amber', 'red', 'teal', 'slate')),
    PRIMARY KEY (class_id, topic_id)
);

ALTER TABLE lessons_lesson
    ADD COLUMN kind text NOT NULL DEFAULT 'video' CHECK (kind IN ('video', 'practice')),
    ADD COLUMN question_count int CHECK (question_count > 0),
    ADD COLUMN domain text CHECK (domain IN ('knowledge', 'skills', 'values'));

ALTER TABLE study_squads ADD COLUMN class_id bigint REFERENCES classes_class(id) ON DELETE SET NULL;
CREATE INDEX study_squads_class ON study_squads (class_id) WHERE class_id IS NOT NULL;

ALTER TABLE learner_achievements
    ADD COLUMN class_id bigint REFERENCES classes_class(id) ON DELETE CASCADE,
    ADD COLUMN icon text,
    ADD COLUMN icon_tone text CHECK (icon_tone IN ('blue', 'green', 'amber', 'red', 'teal', 'slate'));
CREATE INDEX learner_achievements_class ON learner_achievements (learner_id, class_id) WHERE class_id IS NOT NULL;

-- +goose Down
DROP INDEX learner_achievements_class;
ALTER TABLE learner_achievements DROP COLUMN icon_tone, DROP COLUMN icon, DROP COLUMN class_id;
DROP INDEX study_squads_class;
ALTER TABLE study_squads DROP COLUMN class_id;
ALTER TABLE lessons_lesson DROP COLUMN domain, DROP COLUMN question_count, DROP COLUMN kind;
DROP TABLE class_topic_guides;
ALTER TABLE classes_class DROP COLUMN ends_on, DROP COLUMN description;
