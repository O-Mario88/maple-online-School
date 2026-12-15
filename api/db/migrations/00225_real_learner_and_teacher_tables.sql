-- +goose Up
-- Drop JSON-blob workspace tables and replace them with normalized relational tables
-- for Learning Passport, Maple Shorts, Learner Projects, Study Squads, Assignment Work/Feedback,
-- Teacher Live Host Console, and Teacher AI Course Studio.

DROP TABLE IF EXISTS teacher_workspace_modules;
DROP TABLE IF EXISTS learner_workspace_modules;

-- 1. Learning Passport (verified report cards come from grading_reportcard + learner_passport_records;
--    certificates come from certificates(holder_id); self-study is tracked in learner_passport_self_study).
CREATE TABLE IF NOT EXISTS learner_passport_profiles (
    learner_user_id BIGINT PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    passport_code   TEXT NOT NULL UNIQUE,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS learner_passport_records (
    id              BIGSERIAL PRIMARY KEY,
    learner_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    term_label      TEXT NOT NULL,
    school_name     TEXT NOT NULL,
    class_label     TEXT NOT NULL,
    average_score   INT NOT NULL DEFAULT 0,
    verified        BOOLEAN NOT NULL DEFAULT true,
    sort_order      INT NOT NULL DEFAULT 0,
    UNIQUE (learner_user_id, term_label)
);

CREATE TABLE IF NOT EXISTS learner_passport_self_study (
    id              BIGSERIAL PRIMARY KEY,
    learner_user_id BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    hours           INT NOT NULL DEFAULT 0,
    completed       BOOLEAN NOT NULL DEFAULT false,
    sort_order      INT NOT NULL DEFAULT 0,
    UNIQUE (learner_user_id, title)
);

-- 2. Maple Shorts (shared between Teacher Shorts Creator and Learner Maple Shorts)
CREATE TABLE IF NOT EXISTS maple_shorts (
    id               BIGSERIAL PRIMARY KEY,
    slug             TEXT NOT NULL UNIQUE,
    teacher_user_id  BIGINT REFERENCES accounts_user(id) ON DELETE SET NULL,
    teacher_name     TEXT NOT NULL,
    title            TEXT NOT NULL,
    subject          TEXT NOT NULL,
    source_label     TEXT NOT NULL DEFAULT '',
    moment_label     TEXT NOT NULL DEFAULT '',
    duration_seconds INT NOT NULL DEFAULT 60,
    likes_count      INT NOT NULL DEFAULT 0,
    status           TEXT NOT NULL DEFAULT 'published',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_maple_shorts_teacher ON maple_shorts (teacher_user_id);
CREATE INDEX IF NOT EXISTS idx_maple_shorts_status ON maple_shorts (status);

-- 3. Learner Projects (NCDC competency projects with tasks, attachments, discussions, and RACE marks)
CREATE TABLE IF NOT EXISTS learner_projects (
    id                BIGSERIAL PRIMARY KEY,
    learner_user_id   BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    slug              TEXT NOT NULL,
    title             TEXT NOT NULL,
    subject           TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'upcoming',
    date_label        TEXT NOT NULL DEFAULT '',
    progress          DOUBLE PRECISION NOT NULL DEFAULT 0,
    thumb_asset       TEXT NOT NULL DEFAULT '',
    hero_asset        TEXT NOT NULL DEFAULT '',
    card_summary      TEXT NOT NULL DEFAULT '',
    description       TEXT NOT NULL DEFAULT '',
    obj_knowledge     TEXT NOT NULL DEFAULT '',
    obj_skills        TEXT NOT NULL DEFAULT '',
    obj_values        TEXT NOT NULL DEFAULT '',
    skills            TEXT[] NOT NULL DEFAULT '{}',
    instructions      TEXT[] NOT NULL DEFAULT '{}',
    has_race          BOOLEAN NOT NULL DEFAULT false,
    race_relevance    INT NOT NULL DEFAULT 0,
    race_accuracy     INT NOT NULL DEFAULT 0,
    race_coherence    INT NOT NULL DEFAULT 0,
    race_excellence   INT NOT NULL DEFAULT 0,
    comp_kusva        INT[] NOT NULL DEFAULT '{}',
    comp_skills       INT[] NOT NULL DEFAULT '{}',
    comp_profile      INT[] NOT NULL DEFAULT '{}',
    feedback_teacher  TEXT NOT NULL DEFAULT '',
    feedback_date     TEXT NOT NULL DEFAULT '',
    feedback_text     TEXT NOT NULL DEFAULT '',
    sort_order        INT NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (learner_user_id, slug)
);

CREATE TABLE IF NOT EXISTS learner_project_tasks (
    id         BIGSERIAL PRIMARY KEY,
    project_id BIGINT NOT NULL REFERENCES learner_projects(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    state      TEXT NOT NULL DEFAULT 'todo',
    sort_order INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_learner_project_tasks_project ON learner_project_tasks (project_id);

CREATE TABLE IF NOT EXISTS learner_project_attachments (
    id         BIGSERIAL PRIMARY KEY,
    project_id BIGINT NOT NULL REFERENCES learner_projects(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    meta       TEXT NOT NULL DEFAULT '',
    icon_asset TEXT NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS learner_project_discussions (
    id          BIGSERIAL PRIMARY KEY,
    project_id  BIGINT NOT NULL REFERENCES learner_projects(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    body        TEXT NOT NULL,
    when_label  TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Study Squads (membership-gated squads, members, messages, sessions, resources, tasks)
CREATE TABLE IF NOT EXISTS study_squads (
    id              BIGSERIAL PRIMARY KEY,
    slug            TEXT NOT NULL UNIQUE,
    name            TEXT NOT NULL,
    level_label     TEXT NOT NULL DEFAULT '',
    subject         TEXT NOT NULL DEFAULT '',
    icon_asset      TEXT NOT NULL DEFAULT '',
    join_code       TEXT NOT NULL DEFAULT '',
    moderator_name  TEXT NOT NULL DEFAULT '',
    tagline         TEXT NOT NULL DEFAULT '',
    goal_label      TEXT NOT NULL DEFAULT '',
    goal_done       INT NOT NULL DEFAULT 0,
    goal_target     INT NOT NULL DEFAULT 0,
    goal_days_left  INT NOT NULL DEFAULT 0,
    streak_days     INT NOT NULL DEFAULT 0,
    streak_week     TEXT[] NOT NULL DEFAULT '{}',
    questions_count INT NOT NULL DEFAULT 0,
    sessions_count  INT NOT NULL DEFAULT 0,
    resources_count INT NOT NULL DEFAULT 0,
    messages_count  INT NOT NULL DEFAULT 0,
    sort_order      INT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS study_squad_members (
    squad_id          BIGINT NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    user_id           BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    member_key        TEXT NOT NULL,
    display_name      TEXT NOT NULL,
    avatar_asset      TEXT NOT NULL DEFAULT '',
    week_score        INT NOT NULL DEFAULT 0,
    month_score       INT NOT NULL DEFAULT 0,
    goal_contribution INT NOT NULL DEFAULT 0,
    sort_order        INT NOT NULL DEFAULT 0,
    joined_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (squad_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_study_squad_members_user ON study_squad_members (user_id);

CREATE TABLE IF NOT EXISTS study_squad_messages (
    id             BIGSERIAL PRIMARY KEY,
    squad_id       BIGINT NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    sender_user_id BIGINT REFERENCES accounts_user(id) ON DELETE SET NULL,
    sender_key     TEXT NOT NULL,
    time_label     TEXT NOT NULL DEFAULT '',
    body           TEXT NOT NULL,
    image_asset    TEXT NOT NULL DEFAULT '',
    voice_seconds  INT NOT NULL DEFAULT 0,
    reactions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_study_squad_messages_squad ON study_squad_messages (squad_id, id);

CREATE TABLE IF NOT EXISTS study_squad_sessions (
    id             BIGSERIAL PRIMARY KEY,
    squad_id       BIGINT NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    ref_key        TEXT NOT NULL,
    when_label     TEXT NOT NULL,
    title          TEXT NOT NULL,
    going_keys     TEXT[] NOT NULL DEFAULT '{}',
    attendee_count INT NOT NULL DEFAULT 0,
    is_live        BOOLEAN NOT NULL DEFAULT false,
    icon_asset     TEXT NOT NULL DEFAULT '',
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (squad_id, ref_key)
);

CREATE TABLE IF NOT EXISTS study_squad_resources (
    id         BIGSERIAL PRIMARY KEY,
    squad_id   BIGINT NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    ref_key    TEXT NOT NULL,
    title      TEXT NOT NULL,
    meta       TEXT NOT NULL DEFAULT '',
    author_key TEXT NOT NULL DEFAULT '',
    kind       TEXT NOT NULL DEFAULT 'pdf',
    sort_order INT NOT NULL DEFAULT 0,
    UNIQUE (squad_id, ref_key)
);

CREATE TABLE IF NOT EXISTS study_squad_tasks (
    id             BIGSERIAL PRIMARY KEY,
    squad_id       BIGINT NOT NULL REFERENCES study_squads(id) ON DELETE CASCADE,
    ref_key        TEXT NOT NULL,
    title          TEXT NOT NULL,
    assignee_label TEXT NOT NULL DEFAULT 'Everyone',
    due_label      TEXT NOT NULL DEFAULT '',
    done           BOOLEAN NOT NULL DEFAULT false,
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (squad_id, ref_key)
);

-- 5. Learner Assignment Work & Feedback (relational briefs, resources, pages, and structured feedback items)
CREATE TABLE IF NOT EXISTS learner_assignment_briefs (
    id                    BIGSERIAL PRIMARY KEY,
    learner_user_id       BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    ref_key               TEXT NOT NULL,
    title                 TEXT NOT NULL,
    subject_name          TEXT NOT NULL DEFAULT '',
    topic_name            TEXT NOT NULL DEFAULT '',
    crumbs                TEXT[] NOT NULL DEFAULT '{}',
    phone_crumbs          TEXT[] NOT NULL DEFAULT '{}',
    feedback_crumbs       TEXT[] NOT NULL DEFAULT '{}',
    feedback_phone_crumbs TEXT[] NOT NULL DEFAULT '{}',
    kind                  TEXT NOT NULL DEFAULT 'Activity of Integration',
    feedback_kind         TEXT NOT NULL DEFAULT '',
    due_label             TEXT NOT NULL DEFAULT '',
    due_long              TEXT NOT NULL DEFAULT '',
    subtitle              TEXT NOT NULL DEFAULT '',
    scenario              TEXT NOT NULL DEFAULT '',
    competency            TEXT NOT NULL DEFAULT '',
    domains               TEXT[] NOT NULL DEFAULT '{}',
    skills                TEXT[] NOT NULL DEFAULT '{}',
    instructions          TEXT[] NOT NULL DEFAULT '{}',
    questions             TEXT[] NOT NULL DEFAULT '{}',
    editor_draft          TEXT NOT NULL DEFAULT '',
    viva_frame_asset      TEXT NOT NULL DEFAULT '',
    viva_seconds          INT NOT NULL DEFAULT 0,
    viva_max              INT NOT NULL DEFAULT 60,
    viva_tips             TEXT[] NOT NULL DEFAULT '{}',
    attempts_used         INT NOT NULL DEFAULT 0,
    attempts_max          INT NOT NULL DEFAULT 3,
    assessment_label      TEXT NOT NULL DEFAULT 'RACE, out of 10',
    counts_toward         TEXT NOT NULL DEFAULT 'Continuous Assessment (20%)',
    status                TEXT NOT NULL DEFAULT 'assigned',
    submitted_label       TEXT NOT NULL DEFAULT '',
    graded_label          TEXT NOT NULL DEFAULT '',
    verdict               TEXT NOT NULL DEFAULT '',
    verdict_text          TEXT NOT NULL DEFAULT '',
    race_relevance        INT NOT NULL DEFAULT 0,
    race_accuracy         INT NOT NULL DEFAULT 0,
    race_coherence        INT NOT NULL DEFAULT 0,
    race_excellence       INT NOT NULL DEFAULT 0,
    race_note_relevance   TEXT NOT NULL DEFAULT '',
    race_note_accuracy    TEXT NOT NULL DEFAULT '',
    race_note_coherence   TEXT NOT NULL DEFAULT '',
    race_note_excellence  TEXT NOT NULL DEFAULT '',
    values_seen           TEXT[] NOT NULL DEFAULT '{}',
    teacher_name          TEXT NOT NULL DEFAULT '',
    teacher_role          TEXT NOT NULL DEFAULT '',
    teacher_graded_label  TEXT NOT NULL DEFAULT '',
    teacher_phone_graded  TEXT NOT NULL DEFAULT '',
    teacher_photo_asset   TEXT NOT NULL DEFAULT '',
    teacher_voice_seconds INT NOT NULL DEFAULT 0,
    teacher_comment       TEXT NOT NULL DEFAULT '',
    video_frame_asset     TEXT NOT NULL DEFAULT '',
    video_seconds         INT NOT NULL DEFAULT 0,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (learner_user_id, ref_key)
);

CREATE TABLE IF NOT EXISTS learner_assignment_resources (
    id           BIGSERIAL PRIMARY KEY,
    brief_id     BIGINT NOT NULL REFERENCES learner_assignment_briefs(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    meta         TEXT NOT NULL DEFAULT '',
    icon_asset   TEXT NOT NULL DEFAULT '',
    action_label TEXT NOT NULL DEFAULT 'Download',
    sort_order   INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS learner_assignment_pages (
    id          BIGSERIAL PRIMARY KEY,
    brief_id    BIGINT NOT NULL REFERENCES learner_assignment_briefs(id) ON DELETE CASCADE,
    page_kind   TEXT NOT NULL DEFAULT 'work',
    image_asset TEXT NOT NULL DEFAULT '',
    thumb_asset TEXT NOT NULL DEFAULT '',
    note        TEXT,
    sort_order  INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS learner_assignment_feedback_items (
    id           BIGSERIAL PRIMARY KEY,
    brief_id     BIGINT NOT NULL REFERENCES learner_assignment_briefs(id) ON DELETE CASCADE,
    item_kind    TEXT NOT NULL,
    at_seconds   INT NOT NULL DEFAULT 0,
    item_key     TEXT NOT NULL DEFAULT '',
    title        TEXT NOT NULL DEFAULT '',
    subtitle     TEXT NOT NULL DEFAULT '',
    action_label TEXT NOT NULL DEFAULT '',
    icon_asset   TEXT NOT NULL DEFAULT '',
    score_level  INT NOT NULL DEFAULT 0,
    options      TEXT[] NOT NULL DEFAULT '{}',
    answer_index INT NOT NULL DEFAULT 0,
    sort_order   INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_learner_assignment_feedback_brief ON learner_assignment_feedback_items (brief_id, item_kind);

-- 6. Teacher Live Host Console (real host session, materials, participants, pulse quiz, breakouts, chat)
CREATE TABLE IF NOT EXISTS teacher_host_sessions (
    id                    BIGSERIAL PRIMARY KEY,
    teacher_user_id       BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    session_slug          TEXT NOT NULL,
    course_title          TEXT NOT NULL,
    topic_title           TEXT NOT NULL,
    elapsed_seconds       INT NOT NULL DEFAULT 0,
    students_count        INT NOT NULL DEFAULT 0,
    co_teachers_count     INT NOT NULL DEFAULT 0,
    teacher_video_asset   TEXT NOT NULL DEFAULT '',
    pdf_filename          TEXT NOT NULL DEFAULT '',
    pdf_page              INT NOT NULL DEFAULT 1,
    pdf_total_pages       INT NOT NULL DEFAULT 1,
    pdf_heading           TEXT NOT NULL DEFAULT '',
    pdf_prompt            TEXT NOT NULL DEFAULT '',
    pdf_equation          TEXT NOT NULL DEFAULT '',
    pdf_steps             TEXT[] NOT NULL DEFAULT '{}',
    draw_student_ref      TEXT NOT NULL DEFAULT '',
    others_count          INT NOT NULL DEFAULT 0,
    quiz_duration_seconds INT NOT NULL DEFAULT 15,
    quiz_question         TEXT NOT NULL DEFAULT '',
    comprehension_percent INT NOT NULL DEFAULT 0,
    comprehension_strong  INT NOT NULL DEFAULT 0,
    comprehension_good    INT NOT NULL DEFAULT 0,
    comprehension_help    INT NOT NULL DEFAULT 0,
    comprehension_stuck   INT NOT NULL DEFAULT 0,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (teacher_user_id, session_slug)
);

CREATE TABLE IF NOT EXISTS teacher_host_materials (
    id         BIGSERIAL PRIMARY KEY,
    session_id BIGINT NOT NULL REFERENCES teacher_host_sessions(id) ON DELETE CASCADE,
    ref_key    TEXT NOT NULL,
    title      TEXT NOT NULL,
    kind       TEXT NOT NULL DEFAULT 'pdf',
    color_hex  TEXT NOT NULL DEFAULT '#1D4ED8',
    sort_order INT NOT NULL DEFAULT 0,
    UNIQUE (session_id, ref_key)
);

CREATE TABLE IF NOT EXISTS teacher_host_participants (
    id           BIGSERIAL PRIMARY KEY,
    session_id   BIGINT NOT NULL REFERENCES teacher_host_sessions(id) ON DELETE CASCADE,
    ref_key      TEXT NOT NULL,
    student_name TEXT NOT NULL,
    photo_asset  TEXT NOT NULL DEFAULT '',
    muted        BOOLEAN NOT NULL DEFAULT false,
    sort_order   INT NOT NULL DEFAULT 0,
    UNIQUE (session_id, ref_key)
);

CREATE TABLE IF NOT EXISTS teacher_host_quiz_options (
    id         BIGSERIAL PRIMARY KEY,
    session_id BIGINT NOT NULL REFERENCES teacher_host_sessions(id) ON DELETE CASCADE,
    letter     TEXT NOT NULL,
    formula    TEXT NOT NULL,
    is_correct BOOLEAN NOT NULL DEFAULT false,
    sort_order INT NOT NULL DEFAULT 0,
    UNIQUE (session_id, letter)
);

CREATE TABLE IF NOT EXISTS teacher_host_breakouts (
    id             BIGSERIAL PRIMARY KEY,
    session_id     BIGINT NOT NULL REFERENCES teacher_host_sessions(id) ON DELETE CASCADE,
    ref_key        TEXT NOT NULL,
    room_name      TEXT NOT NULL,
    students_count INT NOT NULL DEFAULT 0,
    sort_order     INT NOT NULL DEFAULT 0,
    UNIQUE (session_id, ref_key)
);

CREATE TABLE IF NOT EXISTS teacher_host_messages (
    id          BIGSERIAL PRIMARY KEY,
    session_id  BIGINT NOT NULL REFERENCES teacher_host_sessions(id) ON DELETE CASCADE,
    sender_name TEXT NOT NULL,
    time_label  TEXT NOT NULL DEFAULT '',
    body        TEXT NOT NULL,
    photo_asset TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Teacher AI Course Studio (normalized course drafts, levels, lessons, competencies, resources)
CREATE TABLE IF NOT EXISTS teacher_studio_courses (
    id                         BIGSERIAL PRIMARY KEY,
    teacher_user_id            BIGINT NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    slug                       TEXT NOT NULL,
    title                      TEXT NOT NULL,
    status                     TEXT NOT NULL DEFAULT 'Draft',
    description                TEXT NOT NULL DEFAULT '',
    lessons_count              INT NOT NULL DEFAULT 0,
    board_label                TEXT NOT NULL DEFAULT '',
    subject_label              TEXT NOT NULL DEFAULT '',
    sample_file                TEXT NOT NULL DEFAULT '',
    cover_asset                TEXT NOT NULL DEFAULT '',
    preview_lesson_title       TEXT NOT NULL DEFAULT '',
    preview_lesson_length      TEXT NOT NULL DEFAULT '',
    preview_lesson_video_asset TEXT NOT NULL DEFAULT '',
    quiz_kind                  TEXT NOT NULL DEFAULT 'Multiple Choice',
    quiz_marks                 TEXT NOT NULL DEFAULT '1 mark',
    quiz_question              TEXT NOT NULL DEFAULT '',
    quiz_options               TEXT[] NOT NULL DEFAULT '{}',
    quiz_answer_index          INT NOT NULL DEFAULT 0,
    objectives                 TEXT[] NOT NULL DEFAULT '{}',
    updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (teacher_user_id, slug)
);

CREATE TABLE IF NOT EXISTS teacher_studio_levels (
    id            BIGSERIAL PRIMARY KEY,
    course_id     BIGINT NOT NULL REFERENCES teacher_studio_courses(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    tag           TEXT NOT NULL DEFAULT '',
    tone          TEXT NOT NULL DEFAULT 'blue',
    lessons_count INT NOT NULL DEFAULT 0,
    quizzes_count INT NOT NULL DEFAULT 0,
    sort_order    INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS teacher_studio_lessons (
    id         BIGSERIAL PRIMARY KEY,
    level_id   BIGINT NOT NULL REFERENCES teacher_studio_levels(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    kind       TEXT NOT NULL DEFAULT 'Video + Quiz',
    minutes    INT NOT NULL DEFAULT 30,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS teacher_studio_competencies (
    id         BIGSERIAL PRIMARY KEY,
    course_id  BIGINT NOT NULL REFERENCES teacher_studio_courses(id) ON DELETE CASCADE,
    code       TEXT NOT NULL,
    name       TEXT NOT NULL,
    level_num  INT NOT NULL DEFAULT 1,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS teacher_studio_resources (
    id         BIGSERIAL PRIMARY KEY,
    course_id  BIGINT NOT NULL REFERENCES teacher_studio_courses(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    detail     TEXT NOT NULL DEFAULT '',
    icon_name  TEXT NOT NULL DEFAULT 'notes',
    sort_order INT NOT NULL DEFAULT 0
);

-- +goose Down
DROP TABLE IF EXISTS teacher_studio_resources;
DROP TABLE IF EXISTS teacher_studio_competencies;
DROP TABLE IF EXISTS teacher_studio_lessons;
DROP TABLE IF EXISTS teacher_studio_levels;
DROP TABLE IF EXISTS teacher_studio_courses;
DROP TABLE IF EXISTS teacher_host_messages;
DROP TABLE IF EXISTS teacher_host_breakouts;
DROP TABLE IF EXISTS teacher_host_quiz_options;
DROP TABLE IF EXISTS teacher_host_participants;
DROP TABLE IF EXISTS teacher_host_materials;
DROP TABLE IF EXISTS teacher_host_sessions;
DROP TABLE IF EXISTS learner_assignment_feedback_items;
DROP TABLE IF EXISTS learner_assignment_pages;
DROP TABLE IF EXISTS learner_assignment_resources;
DROP TABLE IF EXISTS learner_assignment_briefs;
DROP TABLE IF EXISTS study_squad_tasks;
DROP TABLE IF EXISTS study_squad_resources;
DROP TABLE IF EXISTS study_squad_sessions;
DROP TABLE IF EXISTS study_squad_messages;
DROP TABLE IF EXISTS study_squad_members;
DROP TABLE IF EXISTS study_squads;
DROP TABLE IF EXISTS learner_project_discussions;
DROP TABLE IF EXISTS learner_project_attachments;
DROP TABLE IF EXISTS learner_project_tasks;
DROP TABLE IF EXISTS learner_projects;
DROP TABLE IF EXISTS maple_shorts;
DROP TABLE IF EXISTS learner_passport_self_study;
DROP TABLE IF EXISTS learner_passport_records;
DROP TABLE IF EXISTS learner_passport_profiles;
