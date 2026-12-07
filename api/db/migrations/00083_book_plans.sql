-- +goose Up
-- N6a (docs/curriculum-ncdc.md section 12): the book plan. Each class and subject's learner's book and teacher's guide
-- is planned from the catalogue when asked: a chapter per topic in planner order, sized by its periods. A book's length
-- starts from the Textbook Specification's Appendix A where it prints one, else Maple's default; a platform admin may
-- set another, kept here.
CREATE TABLE book_plan_extents (
    class_level_id bigint      NOT NULL REFERENCES curriculum_classlevel(id) ON DELETE CASCADE,
    subject_id     bigint      NOT NULL REFERENCES curriculum_subject(id) ON DELETE CASCADE,
    book           text        NOT NULL CHECK (book IN ('learners_book', 'teachers_guide')),
    pages          smallint    NOT NULL CHECK (pages BETWEEN 16 AND 800),
    set_by         bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    set_at         timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (class_level_id, subject_id, book)
);

-- A content task (7b) can ask for a chapter of one of the topic's books rather than for whatever fills its books gap.
ALTER TABLE content_tasks
    ADD COLUMN book text NOT NULL DEFAULT '' CHECK (book IN ('', 'learners_book', 'teachers_guide')),
    ADD CONSTRAINT content_tasks_book_kind CHECK (book = '' OR kind = 'books');

-- +goose Down
ALTER TABLE content_tasks DROP CONSTRAINT content_tasks_book_kind, DROP COLUMN book;
DROP TABLE book_plan_extents;
