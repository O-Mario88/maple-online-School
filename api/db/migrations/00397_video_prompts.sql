-- +goose Up
-- Questions a teacher puts at moments of a lesson's recording, to have the learner think as they watch: what comes
-- next (predict), a moment to work something out (pause), their answer beside the teacher's (compare) and what they
-- take away (takeaway). They belong to one recording, so a new recording of the lesson starts with none: a moment in
-- one video means nothing in another. The caption is what was being said there when the question was written.
CREATE TABLE lesson_video_prompts (
    id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    recording_id bigint      NOT NULL REFERENCES lessons_lessonrecording(id) ON DELETE CASCADE,
    at_seconds   integer     NOT NULL CHECK (at_seconds >= 0),
    kind         text        NOT NULL CHECK (kind IN ('predict', 'pause', 'compare', 'takeaway')),
    prompt       text        NOT NULL CHECK (length(prompt) BETWEEN 1 AND 300),
    -- What the learner reads once they have answered; a comparison has nothing to compare with without it.
    note         text        NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
    caption      text        NOT NULL DEFAULT '' CHECK (length(caption) <= 1000),
    written_by   bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    -- Taken off after learners had answered it, so what they wrote is kept.
    retired_at   timestamptz,
    CHECK (kind <> 'compare' OR note <> '')
);
CREATE INDEX lesson_video_prompts_recording ON lesson_video_prompts (recording_id, at_seconds);
CREATE INDEX lesson_video_prompts_written_by ON lesson_video_prompts (written_by) WHERE written_by IS NOT NULL;

-- What a learner wrote at a question, or that they left it. An answer stands; one they left may still be answered.
CREATE TABLE lesson_video_replies (
    prompt_id  bigint      NOT NULL REFERENCES lesson_video_prompts(id) ON DELETE CASCADE,
    user_id    bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    reply      text        NOT NULL DEFAULT '' CHECK (length(reply) <= 1000),
    skipped    boolean     NOT NULL DEFAULT false,
    replied_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (prompt_id, user_id),
    CHECK (skipped = (reply = ''))
);
CREATE INDEX lesson_video_replies_user ON lesson_video_replies (user_id);

-- +goose Down
DROP TABLE lesson_video_replies;
DROP TABLE lesson_video_prompts;
