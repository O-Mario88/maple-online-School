-- +goose Up
-- What a teacher says about a mark, kept with the mark itself: what they noted under each criterion, their voice note
-- and video, the pages they wrote on, and practice for what the learner missed. The score, comment, dates and rubric
-- stay in grading_graderecord.
CREATE TABLE grade_feedback (
    grade_id         bigint PRIMARY KEY REFERENCES grading_graderecord (id) ON DELETE CASCADE,
    summary          text NOT NULL DEFAULT '' CHECK (length(summary) <= 500),
    criterion_notes  jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(criterion_notes) = 'object'),
    skills           jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(skills) = 'array'),
    next_steps       text NOT NULL DEFAULT '' CHECK (length(next_steps) <= 500),
    voice_media      uuid REFERENCES media_files (id) ON DELETE SET NULL,
    voice_seconds    integer NOT NULL DEFAULT 0 CHECK (voice_seconds >= 0),
    video_media      uuid REFERENCES media_files (id) ON DELETE SET NULL,
    video_frame      uuid REFERENCES media_files (id) ON DELETE SET NULL,
    video_seconds    integer NOT NULL DEFAULT 0 CHECK (video_seconds >= 0),
    video_title      text NOT NULL DEFAULT '',
    video_text       text NOT NULL DEFAULT '',
    video_chapters   jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(video_chapters) = 'array'),
    video_transcript jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(video_transcript) = 'array'),
    practice_topic   text NOT NULL DEFAULT '',
    practice         jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(practice) = 'array')
);

CREATE TABLE grade_feedback_pages (
    grade_id bigint NOT NULL REFERENCES grade_feedback (grade_id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position > 0),
    media_id uuid NOT NULL REFERENCES media_files (id) ON DELETE CASCADE,
    note     text NOT NULL DEFAULT '',
    PRIMARY KEY (grade_id, position)
);

-- The learner's last try at the practice. It never changes the mark.
CREATE TABLE grade_practice_results (
    grade_id     bigint PRIMARY KEY REFERENCES grade_feedback (grade_id) ON DELETE CASCADE,
    picks        integer[] NOT NULL,
    correct      integer NOT NULL CHECK (correct >= 0),
    completed_at timestamptz NOT NULL DEFAULT now()
);

-- A teacher's video walkthrough, up to 100 MB.
ALTER TABLE media_files DROP CONSTRAINT media_files_content_type_check, DROP CONSTRAINT media_files_size_bytes_check;
ALTER TABLE media_files
    ADD CONSTRAINT media_files_content_type_check CHECK (content_type = ANY (ARRAY['image/jpeg', 'image/png', 'image/webp',
        'audio/mp4', 'audio/webm', 'audio/mpeg', 'audio/ogg', 'video/mp4', 'application/pdf', 'application/zip'])),
    ADD CONSTRAINT media_files_size_bytes_check CHECK (size_bytes >= 1 AND size_bytes <= CASE
        WHEN content_type = 'video/mp4' THEN 104857600
        WHEN content_type IN ('application/pdf', 'application/zip') THEN 26214400
        ELSE 5242880 END);

-- The learner's copy of the work held a second mark, teacher and dates of its own, which only the sample ever filled.
DROP TABLE learner_assignment_feedback_items;
DROP TABLE learner_assignment_pages;
ALTER TABLE learner_assignment_briefs
    DROP COLUMN feedback_crumbs, DROP COLUMN feedback_phone_crumbs, DROP COLUMN feedback_kind,
    DROP COLUMN submitted_label, DROP COLUMN graded_label, DROP COLUMN verdict, DROP COLUMN verdict_text, DROP COLUMN cbc_level,
    DROP COLUMN race_relevance, DROP COLUMN race_accuracy, DROP COLUMN race_coherence, DROP COLUMN race_excellence,
    DROP COLUMN race_note_relevance, DROP COLUMN race_note_accuracy, DROP COLUMN race_note_coherence, DROP COLUMN race_note_excellence,
    DROP COLUMN race_max_per_criterion, DROP COLUMN score_obtained, DROP COLUMN score_max, DROP COLUMN values_seen,
    DROP COLUMN teacher_name, DROP COLUMN teacher_role, DROP COLUMN teacher_country, DROP COLUMN teacher_verified,
    DROP COLUMN teacher_graded_label, DROP COLUMN teacher_phone_graded, DROP COLUMN teacher_photo_asset,
    DROP COLUMN teacher_voice_seconds, DROP COLUMN teacher_comment, DROP COLUMN video_title, DROP COLUMN video_subtitle,
    DROP COLUMN video_frame_asset, DROP COLUMN video_seconds, DROP COLUMN next_steps_summary, DROP COLUMN correction_formula,
    DROP COLUMN revisit_skill, DROP COLUMN practice_result_json;

-- +goose Down
ALTER TABLE learner_assignment_briefs
    ADD COLUMN feedback_crumbs text[] NOT NULL DEFAULT '{}', ADD COLUMN feedback_phone_crumbs text[] NOT NULL DEFAULT '{}',
    ADD COLUMN feedback_kind text NOT NULL DEFAULT '', ADD COLUMN submitted_label text NOT NULL DEFAULT '',
    ADD COLUMN graded_label text NOT NULL DEFAULT '', ADD COLUMN verdict text NOT NULL DEFAULT '',
    ADD COLUMN verdict_text text NOT NULL DEFAULT '', ADD COLUMN cbc_level text NOT NULL DEFAULT '',
    ADD COLUMN race_relevance integer NOT NULL DEFAULT 0, ADD COLUMN race_accuracy integer NOT NULL DEFAULT 0,
    ADD COLUMN race_coherence integer NOT NULL DEFAULT 0, ADD COLUMN race_excellence integer NOT NULL DEFAULT 0,
    ADD COLUMN race_note_relevance text NOT NULL DEFAULT '', ADD COLUMN race_note_accuracy text NOT NULL DEFAULT '',
    ADD COLUMN race_note_coherence text NOT NULL DEFAULT '', ADD COLUMN race_note_excellence text NOT NULL DEFAULT '',
    ADD COLUMN race_max_per_criterion integer NOT NULL DEFAULT 5, ADD COLUMN score_obtained integer NOT NULL DEFAULT 0,
    ADD COLUMN score_max integer NOT NULL DEFAULT 20, ADD COLUMN values_seen text[] NOT NULL DEFAULT '{}',
    ADD COLUMN teacher_name text NOT NULL DEFAULT '', ADD COLUMN teacher_role text NOT NULL DEFAULT '',
    ADD COLUMN teacher_country text NOT NULL DEFAULT '', ADD COLUMN teacher_verified boolean NOT NULL DEFAULT true,
    ADD COLUMN teacher_graded_label text NOT NULL DEFAULT '', ADD COLUMN teacher_phone_graded text NOT NULL DEFAULT '',
    ADD COLUMN teacher_photo_asset text NOT NULL DEFAULT '', ADD COLUMN teacher_voice_seconds integer NOT NULL DEFAULT 0,
    ADD COLUMN teacher_comment text NOT NULL DEFAULT '', ADD COLUMN video_title text NOT NULL DEFAULT '',
    ADD COLUMN video_subtitle text NOT NULL DEFAULT '', ADD COLUMN video_frame_asset text NOT NULL DEFAULT '',
    ADD COLUMN video_seconds integer NOT NULL DEFAULT 0, ADD COLUMN next_steps_summary text NOT NULL DEFAULT '',
    ADD COLUMN correction_formula text NOT NULL DEFAULT '', ADD COLUMN revisit_skill text NOT NULL DEFAULT '',
    ADD COLUMN practice_result_json jsonb;
CREATE TABLE learner_assignment_pages (
    id          bigserial PRIMARY KEY,
    brief_id    bigint NOT NULL REFERENCES learner_assignment_briefs (id) ON DELETE CASCADE,
    page_kind   text NOT NULL DEFAULT 'work',
    image_asset text NOT NULL DEFAULT '',
    thumb_asset text NOT NULL DEFAULT '',
    note        text,
    sort_order  integer NOT NULL DEFAULT 0
);
CREATE TABLE learner_assignment_feedback_items (
    id           bigserial PRIMARY KEY,
    brief_id     bigint NOT NULL REFERENCES learner_assignment_briefs (id) ON DELETE CASCADE,
    item_kind    text NOT NULL,
    at_seconds   integer NOT NULL DEFAULT 0,
    item_key     text NOT NULL DEFAULT '',
    title        text NOT NULL DEFAULT '',
    subtitle     text NOT NULL DEFAULT '',
    action_label text NOT NULL DEFAULT '',
    icon_asset   text NOT NULL DEFAULT '',
    score_level  integer NOT NULL DEFAULT 0,
    options      text[] NOT NULL DEFAULT '{}',
    answer_index integer NOT NULL DEFAULT 0,
    sort_order   integer NOT NULL DEFAULT 0,
    explanation  text NOT NULL DEFAULT '',
    skill_group  text NOT NULL DEFAULT ''
);
CREATE INDEX idx_learner_assignment_feedback_brief ON learner_assignment_feedback_items (brief_id, item_kind);

DROP TABLE grade_practice_results;
DROP TABLE grade_feedback_pages;
DROP TABLE grade_feedback;
DELETE FROM media_files WHERE content_type = 'video/mp4';
ALTER TABLE media_files DROP CONSTRAINT media_files_content_type_check, DROP CONSTRAINT media_files_size_bytes_check;
ALTER TABLE media_files
    ADD CONSTRAINT media_files_content_type_check CHECK (content_type = ANY (ARRAY['image/jpeg', 'image/png', 'image/webp',
        'audio/mp4', 'audio/webm', 'audio/mpeg', 'audio/ogg', 'application/pdf', 'application/zip'])),
    ADD CONSTRAINT media_files_size_bytes_check CHECK (size_bytes >= 1 AND size_bytes <= CASE
        WHEN content_type IN ('application/pdf', 'application/zip') THEN 26214400
        ELSE 5242880 END);
