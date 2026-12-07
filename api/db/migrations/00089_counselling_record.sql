-- +goose Up
-- A confidential counselling record (docs/curriculum-ncdc.md section 14, N8c). NCDC's Guidelines on the Utilisation
-- of School Time between 2:55 pm and 4:30 pm (2024, pp. 11–12) keep guidance and counselling in co-curricular time,
-- in a confidential place, over three areas: academic, career and psychosocial. Integration of Guidance and
-- Counselling (NCDC 2019, pp. 35–44) sets the session's stages: notes only with the learner's permission, a plan, a
-- referral where the counsellor cannot help, and a follow-up. Only a session's author reads it; a school's leaders
-- see counts and due follow-ups, never what was said, and nothing here reaches a learner, parent, report or AI.

-- The teachers a school names to counsel, besides its counsellors (the counselor role), who counsel by their role.
CREATE TABLE counselling_counsellors (
    institution_id bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    user_id        bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    named_by       bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    named_at       timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (institution_id, user_id)
);

-- One session, individual or with a group. Its notes are kept only when the learners agreed to them, and go with
-- its author: when the author's account is deleted, no one else can ever read them, so the session goes too.
CREATE TABLE counselling_sessions (
    id             bigserial   PRIMARY KEY,
    institution_id bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    author_id      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    held_on        date        NOT NULL,
    style          text        NOT NULL CHECK (style IN ('individual', 'group')),
    area           text        NOT NULL CHECK (area IN ('academic', 'career', 'psychosocial')),
    notes_agreed   boolean     NOT NULL,
    notes          text        NOT NULL DEFAULT '' CHECK (length(notes) <= 4000),
    plan           text        NOT NULL DEFAULT '' CHECK (length(plan) <= 1000),
    referral       text        NOT NULL DEFAULT '' CHECK (length(referral) <= 500),
    follow_up_on   date,
    closed_at      timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    CHECK (notes_agreed OR notes = ''),
    CHECK (follow_up_on IS NULL OR follow_up_on >= held_on)
);

CREATE INDEX counselling_sessions_author ON counselling_sessions (author_id, held_on DESC);
CREATE INDEX counselling_sessions_school ON counselling_sessions (institution_id, follow_up_on) WHERE closed_at IS NULL;

-- The learners a session was with: one for an individual session, two or more for a group.
CREATE TABLE counselling_session_learners (
    session_id bigint NOT NULL REFERENCES counselling_sessions(id) ON DELETE CASCADE,
    learner_id bigint NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    PRIMARY KEY (session_id, learner_id)
);

-- +goose Down
DROP TABLE counselling_session_learners;
DROP TABLE counselling_sessions;
DROP TABLE counselling_counsellors;
