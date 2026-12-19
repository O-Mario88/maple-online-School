-- +goose Up
-- Targeted study recommendations (Edwin's brief, 18 Dec 2026): a teacher or authorised tutor recommends an
-- exact piece of study for a skill to one learner or a group; each learner sees it in their plan, their
-- approved parents see a practical way to help, and the teacher follows what happened. A recommendation is
-- versioned (every edit or withdrawal keeps the earlier version), keeps its author, and never stands in for
-- the learner's marks: events record use and barriers, and only marked work changes mastery.
CREATE TABLE study_recommendations (
    id bigserial PRIMARY KEY,
    author_id bigint NOT NULL REFERENCES accounts_user (id),
    school_id bigint REFERENCES institutions_institution (id),
    idempotency_key text NOT NULL,
    version integer NOT NULL DEFAULT 1,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn', 'replaced')),
    replaced_by bigint REFERENCES study_recommendations (id),
    exam text NOT NULL DEFAULT '',
    subject text NOT NULL,
    skill text NOT NULL,
    misconception text NOT NULL DEFAULT '',
    goal text NOT NULL,
    criterion text NOT NULL,
    purpose text NOT NULL CHECK (purpose IN ('support', 'consolidation', 'challenge', 'exam_practice')),
    required boolean NOT NULL DEFAULT false,
    resource_kind text NOT NULL CHECK (resource_kind IN (
        'library_item', 'past_paper', 'video', 'live_session', 'project', 'practical', 'squad', 'other')),
    content_item_id uuid REFERENCES resources_contentitem (id),
    resource_ref text NOT NULL DEFAULT '',
    resource_title text NOT NULL,
    segment jsonb NOT NULL DEFAULT '{}'::jsonb,
    steps jsonb NOT NULL DEFAULT '[]'::jsonb,
    effort_minutes integer NOT NULL CHECK (effort_minutes BETWEEN 1 AND 600),
    due_on date,
    review_on date,
    fallback text NOT NULL DEFAULT '',
    parent_prompt text NOT NULL DEFAULT '',
    teacher_note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (author_id, idempotency_key)
);
CREATE INDEX study_recommendations_author_idx ON study_recommendations (author_id, status);
CREATE INDEX study_recommendations_review_idx ON study_recommendations (review_on) WHERE status = 'active';

-- Every version as it was published or edited, with who changed it.
CREATE TABLE study_recommendation_versions (
    recommendation_id bigint NOT NULL REFERENCES study_recommendations (id) ON DELETE CASCADE,
    version integer NOT NULL,
    snapshot jsonb NOT NULL,
    changed_by bigint NOT NULL REFERENCES accounts_user (id),
    changed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (recommendation_id, version)
);

-- Who it went to. A learner excluded at preview never gets a row; one removed later keeps theirs, marked.
CREATE TABLE study_recommendation_recipients (
    recommendation_id bigint NOT NULL REFERENCES study_recommendations (id) ON DELETE CASCADE,
    learner_id bigint NOT NULL REFERENCES accounts_user (id),
    state text NOT NULL DEFAULT 'assigned' CHECK (state IN (
        'assigned', 'started', 'attempted', 'blocked', 'awaiting_marking', 'reassessed', 'retained', 'removed')),
    blocked_reason text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (recommendation_id, learner_id)
);
CREATE INDEX study_recommendation_recipients_learner_idx ON study_recommendation_recipients (learner_id, state);

-- What the learner did and said about it. The learner's device sends a stable event id, so a retried or
-- replayed event is stored once. Never a grade.
CREATE TABLE study_recommendation_events (
    id bigserial PRIMARY KEY,
    recommendation_id bigint NOT NULL REFERENCES study_recommendations (id) ON DELETE CASCADE,
    learner_id bigint NOT NULL REFERENCES accounts_user (id),
    event_key text NOT NULL,
    kind text NOT NULL CHECK (kind IN (
        'opened', 'resumed', 'finished', 'too_easy', 'too_difficult', 'already_know', 'other_format',
        'no_data_or_device', 'broken_link', 'ask_teacher')),
    detail jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (learner_id, event_key)
);
CREATE INDEX study_recommendation_events_rec_idx ON study_recommendation_events (recommendation_id, kind);

-- What an approved parent did to help. Kept apart from the learner's own evidence: it can never mark the
-- work done.
CREATE TABLE study_support_actions (
    id bigserial PRIMARY KEY,
    recommendation_id bigint NOT NULL REFERENCES study_recommendations (id) ON DELETE CASCADE,
    learner_id bigint NOT NULL REFERENCES accounts_user (id),
    parent_id bigint NOT NULL REFERENCES accounts_user (id),
    action text NOT NULL CHECK (action IN ('schedule', 'tried', 'other_format', 'request_help')),
    note text NOT NULL DEFAULT '',
    scheduled_for timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX study_support_actions_rec_idx ON study_support_actions (recommendation_id, learner_id);

-- +goose Down
DROP TABLE study_support_actions;
DROP TABLE study_recommendation_events;
DROP TABLE study_recommendation_recipients;
DROP TABLE study_recommendation_versions;
DROP TABLE study_recommendations;
