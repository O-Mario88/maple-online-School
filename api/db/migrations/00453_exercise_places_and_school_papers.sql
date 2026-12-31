-- +goose Up
-- Where a teacher's own questions and past papers go (Edwin, 31 December 2026): questions a teacher types are an
-- exercise, placed after a lesson or at the end of its sub-topic, and a past paper they upload goes to the Past Papers
-- page.

-- The lesson an exercise follows; without one it is at the end of its sub-topic.
ALTER TABLE exercises ADD COLUMN lesson_id bigint REFERENCES lessons_lesson(id) ON DELETE SET NULL;
CREATE INDEX exercises_lesson ON exercises (lesson_id) WHERE lesson_id IS NOT NULL;

-- A past paper a teacher uploaded for their school's learners of one class level and subject. The file is an item of the
-- teacher's library, so putting that in the trash takes the paper away too. It holds no questions Maple could mark:
-- learners read it, and it never stands in for one of Maple's own papers.
CREATE TABLE school_papers (
    id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id      bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    class_level_id bigint      NOT NULL REFERENCES curriculum_classlevel(id) ON DELETE CASCADE,
    subject_id     bigint      NOT NULL REFERENCES curriculum_subject(id) ON DELETE CASCADE,
    item_id        uuid        NOT NULL UNIQUE REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    -- national is the examination the class leads to, named in exam and board; mock and school are the school's own.
    kind           text        NOT NULL CHECK (kind IN ('national', 'mock', 'school')),
    exam           text        NOT NULL CHECK (exam <> ''),
    board          text        NOT NULL CHECK (board <> ''),
    year           int         NOT NULL CHECK (year BETWEEN 1980 AND 2100),
    paper          text        NOT NULL CHECK (char_length(paper) BETWEEN 1 AND 40),
    minutes        int         NOT NULL CHECK (minutes BETWEEN 5 AND 300),
    marks          int         NOT NULL CHECK (marks BETWEEN 1 AND 300),
    added_by       bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    added_at       timestamptz NOT NULL DEFAULT now(),
    -- Taken off the Past Papers page, the file staying in the teacher's library.
    withdrawn_at   timestamptz
);
CREATE INDEX school_papers_place ON school_papers (school_id, class_level_id, subject_id) WHERE withdrawn_at IS NULL;
CREATE INDEX school_papers_level ON school_papers (class_level_id);
CREATE INDEX school_papers_subject ON school_papers (subject_id);
CREATE INDEX school_papers_added_by ON school_papers (added_by) WHERE added_by IS NOT NULL;

CREATE TABLE school_paper_saves (
    user_id  bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    paper_id bigint      NOT NULL REFERENCES school_papers(id) ON DELETE CASCADE,
    saved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, paper_id)
);
CREATE INDEX school_paper_saves_paper ON school_paper_saves (paper_id);

-- Whether a paper is on a learner's Past Papers page: it hasn't been taken away, and they are in a class of its school
-- and level that is on its subject, or that is taught it on the timetable.
-- +goose StatementBegin
CREATE FUNCTION school_paper_reaches(wanted bigint, learner bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT EXISTS (
        SELECT 1 FROM school_papers p
        JOIN resources_contentitem i ON i.id = p.item_id AND i.archived_at IS NULL
        JOIN classes_class c ON c.institution_id = p.school_id AND c.class_level_id = p.class_level_id
        JOIN classes_classenrollment e ON e.enrolled_class_id = c.id AND e.student_id = learner AND e.status = 'active'
        LEFT JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
        WHERE p.id = wanted AND p.withdrawn_at IS NULL
          AND (o.subject_id = p.subject_id
               OR EXISTS (SELECT 1 FROM scheduling_timetableslot t WHERE t.assigned_class_id = c.id AND t.subject_id = p.subject_id
                            AND t.is_active AND NOT t.is_draft)))
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION school_paper_reaches(bigint, bigint);
DROP TABLE school_paper_saves;
DROP TABLE school_papers;
ALTER TABLE exercises DROP COLUMN lesson_id;
