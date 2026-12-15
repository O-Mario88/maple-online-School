-- +goose Up
-- Teacher › Course editor (docs/teacher-course-builder.md): the course a teacher writes, its modules and lessons in
-- order, each lesson's content blocks, video timestamps and questions, the course's objectives and resources, and
-- its pricing, access and completion rules. Publishing makes it a catalogue item.
CREATE TABLE teacher_courses (
    id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id    bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title         text   NOT NULL CHECK (title <> '' AND length(title) <= 120),
    description   text   NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
    board         text   NOT NULL DEFAULT '' CHECK (length(board) <= 80),
    subject       text   NOT NULL DEFAULT '' CHECK (length(subject) <= 80),
    -- Publishing sends a draft to Maple's quality check (Command › Trust & Safety › Subject Quality); it is listed
    -- once the check is resolved. A fix or removal brings it back to draft with the reviewer's note.
    status        text   NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
    review_note   text   NOT NULL DEFAULT '' CHECK (length(review_note) <= 500),
    case_id       bigint REFERENCES command_trust_cases(id) ON DELETE SET NULL,
    -- Pricing & Access: free for the teacher's classes, a one-time price or a monthly price (UGX).
    price_kind    text   NOT NULL DEFAULT 'free' CHECK (price_kind IN ('free', 'once', 'monthly')),
    price_ugx     bigint NOT NULL DEFAULT 0 CHECK (price_ugx >= 0),
    access        text   NOT NULL DEFAULT 'lifetime' CHECK (access IN ('lifetime', 'term', 'six_months')),
    enrol         text   NOT NULL DEFAULT 'anyone' CHECK (enrol IN ('anyone', 'my_classes', 'invite')),
    -- Completion Settings: when a video counts as done (% watched, 0 = opened), a module quiz's pass mark (%) and
    -- the certificate rule.
    video_done    smallint NOT NULL DEFAULT 80 CHECK (video_done IN (0, 80, 100)),
    quiz_pass     smallint NOT NULL DEFAULT 60 CHECK (quiz_pass BETWEEN 1 AND 100),
    certificate   text   NOT NULL DEFAULT 'all_modules' CHECK (certificate IN ('all_modules', 'final_quiz', 'none')),
    item_id       bigint REFERENCES catalogue_items(id) ON DELETE SET NULL,
    published_at  timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teacher_courses_teacher ON teacher_courses (teacher_id, updated_at DESC);

CREATE TABLE teacher_course_modules (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id bigint  NOT NULL REFERENCES teacher_courses(id) ON DELETE CASCADE,
    title     text    NOT NULL CHECK (title <> '' AND length(title) <= 120),
    position  integer NOT NULL DEFAULT 0
);
CREATE INDEX teacher_course_modules_course ON teacher_course_modules (course_id, position);

CREATE TABLE teacher_course_lessons (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    module_id   bigint  NOT NULL REFERENCES teacher_course_modules(id) ON DELETE CASCADE,
    title       text    NOT NULL CHECK (title <> '' AND length(title) <= 160),
    kind        text    NOT NULL DEFAULT 'lesson' CHECK (kind IN ('lesson', 'quiz')),
    position    integer NOT NULL DEFAULT 0,
    -- Lesson settings: its type, minutes, when it counts as done and its three switches.
    type        text    NOT NULL DEFAULT 'video' CHECK (type IN ('video', 'reading', 'quiz', 'interactive', 'live')),
    minutes     integer NOT NULL DEFAULT 0 CHECK (minutes BETWEEN 0 AND 600),
    done_rule   text    NOT NULL DEFAULT 'watch_80' CHECK (done_rule IN ('watch_80', 'watch_all', 'pass_quiz', 'open')),
    downloads   boolean NOT NULL DEFAULT true,
    comments    boolean NOT NULL DEFAULT true,
    in_nav      boolean NOT NULL DEFAULT true,
    notes       text    NOT NULL DEFAULT '' CHECK (length(notes) <= 20000)
);
CREATE INDEX teacher_course_lessons_module ON teacher_course_lessons (module_id, position);

-- A file the teacher uploads to the course: a download for learners, and what a video, image or PDF block shows.
CREATE TABLE teacher_course_resources (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id    bigint NOT NULL REFERENCES teacher_courses(id) ON DELETE CASCADE,
    module_id    bigint REFERENCES teacher_course_modules(id) ON DELETE SET NULL,
    lesson_id    bigint REFERENCES teacher_course_lessons(id) ON DELETE SET NULL,
    title        text   NOT NULL CHECK (title <> '' AND length(title) <= 200),
    content_type text   NOT NULL,
    size_bytes   bigint NOT NULL CHECK (size_bytes > 0),
    -- A duplicated course's files share their bytes, so the key is not unique.
    storage_key  text   NOT NULL,
    -- Whether learners see it under Resources & Downloads; a block's own file need not be listed there.
    listed       boolean NOT NULL DEFAULT true,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX teacher_course_resources_course ON teacher_course_resources (course_id, created_at);
CREATE INDEX teacher_course_resources_key ON teacher_course_resources (storage_key);
-- The course's cover is one of its image files.
ALTER TABLE teacher_courses ADD COLUMN cover_file_id bigint REFERENCES teacher_course_resources(id) ON DELETE SET NULL;

CREATE TABLE teacher_course_blocks (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lesson_id bigint  NOT NULL REFERENCES teacher_course_lessons(id) ON DELETE CASCADE,
    kind      text    NOT NULL CHECK (kind IN ('video', 'text', 'image', 'pdf', 'quiz', 'interactive', 'youtube', 'drive', 'link', 'discussion')),
    title     text    NOT NULL CHECK (title <> '' AND length(title) <= 160),
    meta      text    NOT NULL DEFAULT '' CHECK (length(meta) <= 80),
    -- The course file a video, image or PDF block shows, or a link for YouTube, Google Drive and web links.
    file_id   bigint  REFERENCES teacher_course_resources(id) ON DELETE SET NULL,
    url       text    NOT NULL DEFAULT '' CHECK (length(url) <= 2000),
    -- A video's length in seconds, for its timestamps.
    seconds   integer NOT NULL DEFAULT 0 CHECK (seconds >= 0),
    position  integer NOT NULL DEFAULT 0
);
CREATE INDEX teacher_course_blocks_lesson ON teacher_course_blocks (lesson_id, position);

CREATE TABLE teacher_course_marks (
    id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    block_id bigint  NOT NULL REFERENCES teacher_course_blocks(id) ON DELETE CASCADE,
    at       integer NOT NULL CHECK (at >= 0),
    label    text    NOT NULL CHECK (label <> '' AND length(label) <= 120),
    kind     text    NOT NULL DEFAULT 'moment' CHECK (kind IN ('intro', 'objectives', 'concept', 'example', 'practice', 'mistakes', 'summary', 'moment'))
);
CREATE INDEX teacher_course_marks_block ON teacher_course_marks (block_id, at);

CREATE TABLE teacher_course_questions (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    lesson_id bigint  NOT NULL REFERENCES teacher_course_lessons(id) ON DELETE CASCADE,
    question  text    NOT NULL CHECK (question <> '' AND length(question) <= 1000),
    answer    text    NOT NULL CHECK (answer <> '' AND length(answer) <= 500),
    options   text[]  NOT NULL DEFAULT '{}',
    position  integer NOT NULL DEFAULT 0
);
CREATE INDEX teacher_course_questions_lesson ON teacher_course_questions (lesson_id, position);

CREATE TABLE teacher_course_objectives (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    course_id bigint  NOT NULL REFERENCES teacher_courses(id) ON DELETE CASCADE,
    text      text    NOT NULL CHECK (text <> '' AND length(text) <= 300),
    position  integer NOT NULL DEFAULT 0
);
CREATE INDEX teacher_course_objectives_course ON teacher_course_objectives (course_id, position);

-- +goose Down
DROP TABLE teacher_course_objectives;
DROP TABLE teacher_course_questions;
DROP TABLE teacher_course_marks;
DROP TABLE teacher_course_blocks;
ALTER TABLE teacher_courses DROP COLUMN cover_file_id;
DROP TABLE teacher_course_resources;
DROP TABLE teacher_course_lessons;
DROP TABLE teacher_course_modules;
DROP TABLE teacher_courses;
