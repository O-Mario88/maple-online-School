-- +goose Up
-- A learner takes a course a teacher published (fault A53): where they are in each lesson, what they finished and
-- their answers to its questions.
CREATE TABLE teacher_course_progress (
    learner_id bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    lesson_id  bigint NOT NULL REFERENCES teacher_course_lessons(id) ON DELETE CASCADE,
    -- Where they are in the lesson's video, and the furthest they reached.
    seconds    integer NOT NULL DEFAULT 0 CHECK (seconds >= 0),
    furthest   integer NOT NULL DEFAULT 0 CHECK (furthest >= seconds),
    finished   boolean NOT NULL DEFAULT false,
    notes_read boolean NOT NULL DEFAULT false,
    opened_at  timestamptz NOT NULL DEFAULT now(),
    done_at    timestamptz,
    PRIMARY KEY (learner_id, lesson_id)
);
CREATE INDEX teacher_course_progress_lesson ON teacher_course_progress (lesson_id);

CREATE TABLE teacher_course_answers (
    learner_id  bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    question_id bigint NOT NULL REFERENCES teacher_course_questions(id) ON DELETE CASCADE,
    choice      integer NOT NULL CHECK (choice >= 0),
    correct     boolean NOT NULL,
    answered_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (learner_id, question_id)
);
CREATE INDEX teacher_course_answers_question ON teacher_course_answers (question_id);

-- The curriculum a teacher types as "Uganda Lower Secondary" is Uganda's; until now such a course was for no
-- learner at all.
INSERT INTO curriculum_board_links (board, track_id, neutral)
SELECT b.board, t.id, false
FROM (VALUES ('uganda', 'UG_CBC'), ('uganda primary', 'UG_CBC'), ('uganda lower secondary', 'UG_CBC'), ('uganda upper secondary', 'UG_CBC'),
             ('uganda advanced secondary', 'UG_CBC'), ('ncdc lower secondary', 'UG_CBC'),
             ('kenya', 'KE_KICD_CBE'), ('kenya cbc', 'KE_KICD_CBE'), ('kenya junior school', 'KE_KICD_CBE'), ('kenya senior school', 'KE_KICD_CBE')) AS b(board, code)
JOIN curriculum_curriculumtrack t ON t.code = b.code
ON CONFLICT DO NOTHING;
UPDATE catalogue_items SET board = board
WHERE curriculum_id IS NULL AND NOT curriculum_neutral AND lower(btrim(board)) IN (SELECT board FROM curriculum_board_links);

-- +goose Down
DROP TABLE teacher_course_answers;
DROP TABLE teacher_course_progress;
