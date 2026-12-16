-- +goose Up
-- The learner's lesson page (/learn/lesson) as its design draws it: a lesson's one-line summary, how hard it is,
-- what it sets out to teach, the practice paper and quiz that follow it, its recording's transcript, a quick
-- check with the learner's answer, and whether the learner has read its notes. Watching and saving a lesson
-- are kept by 00282 (lesson_watch_progress, lesson_saves).
ALTER TABLE lessons_lesson
    ADD COLUMN summary            text   NOT NULL DEFAULT '' CHECK (length(summary) <= 400),
    ADD COLUMN difficulty         text   NOT NULL DEFAULT '' CHECK (difficulty IN ('', 'Beginner', 'Intermediate', 'Advanced')),
    -- Empty draws the topic's competencies instead.
    ADD COLUMN objectives         text[] NOT NULL DEFAULT '{}' CHECK (cardinality(objectives) <= 12),
    ADD COLUMN practice_paper_id  bigint REFERENCES practice_papers(id) ON DELETE SET NULL,
    ADD COLUMN quiz_assessment_id bigint REFERENCES assessments_assessment(id) ON DELETE SET NULL;

CREATE TABLE lesson_transcript_lines (
    id                bigint  GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recording_id      bigint  NOT NULL REFERENCES lessons_lessonrecording(id) ON DELETE CASCADE,
    starts_at_seconds integer NOT NULL CHECK (starts_at_seconds >= 0),
    text              text    NOT NULL CHECK (length(text) BETWEEN 1 AND 1000)
);
CREATE INDEX lesson_transcript_lines_recording ON lesson_transcript_lines (recording_id, starts_at_seconds);

CREATE TABLE lesson_quick_checks (
    lesson_id  bigint  PRIMARY KEY REFERENCES lessons_lesson(id) ON DELETE CASCADE,
    question   text    NOT NULL CHECK (length(question) BETWEEN 1 AND 300),
    options    text[]  NOT NULL CHECK (cardinality(options) BETWEEN 2 AND 6),
    -- The right option's place in options, from 0.
    answer     integer NOT NULL CHECK (answer >= 0 AND answer < cardinality(options)),
    right_note text    NOT NULL DEFAULT '' CHECK (length(right_note) <= 300),
    wrong_note text    NOT NULL DEFAULT '' CHECK (length(wrong_note) <= 300)
);

CREATE TABLE lesson_quick_check_answers (
    user_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    lesson_id   bigint      NOT NULL REFERENCES lesson_quick_checks(lesson_id) ON DELETE CASCADE,
    choice      integer     NOT NULL CHECK (choice >= 0),
    correct     boolean     NOT NULL,
    answered_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE lesson_note_reads (
    user_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    lesson_id bigint      NOT NULL REFERENCES lessons_lesson(id) ON DELETE CASCADE,
    read_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, lesson_id)
);

-- +goose Down
DROP TABLE lesson_note_reads;
DROP TABLE lesson_quick_check_answers;
DROP TABLE lesson_quick_checks;
DROP TABLE lesson_transcript_lines;
ALTER TABLE lessons_lesson
    DROP COLUMN quiz_assessment_id,
    DROP COLUMN practice_paper_id,
    DROP COLUMN objectives,
    DROP COLUMN difficulty,
    DROP COLUMN summary;
