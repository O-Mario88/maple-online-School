-- +goose Up
-- Teacher Class Spaces Manager (/teach/class-spaces).
-- Lets independent and school teachers create, publish, archive, and share online class spaces
-- with 6-digit join codes and WhatsApp invite links.

CREATE TABLE teacher_class_spaces (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id     bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    class_id       bigint      NULL REFERENCES classes_class(id) ON DELETE SET NULL,
    title          text        NOT NULL,
    grade_level    text        NOT NULL DEFAULT 'O-Level',
    subject        text        NOT NULL DEFAULT 'Mathematics',
    term_title     text        NOT NULL DEFAULT 'Term 3 (2026)',
    term_dates     text        NOT NULL DEFAULT '1 Oct – 20 Dec',
    capacity       int         NOT NULL DEFAULT 50 CHECK (capacity >= 5 AND capacity <= 500),
    students_count int         NOT NULL DEFAULT 0 CHECK (students_count >= 0),
    join_method    text        NOT NULL DEFAULT 'code' CHECK (join_method IN ('code', 'whatsapp')),
    join_code      text        NOT NULL UNIQUE,
    status         text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'archived')),
    thumb_key      text        NOT NULL DEFAULT '',
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX teacher_class_spaces_teacher_idx
    ON teacher_class_spaces (teacher_id, status, created_at DESC);

CREATE TABLE teacher_class_space_members (
    space_id   bigint      NOT NULL REFERENCES teacher_class_spaces(id) ON DELETE CASCADE,
    student_id bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    joined_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (space_id, student_id)
);

CREATE INDEX teacher_class_space_members_student_idx
    ON teacher_class_space_members (student_id);

-- +goose Down
DROP TABLE teacher_class_space_members;
DROP TABLE teacher_class_spaces;
