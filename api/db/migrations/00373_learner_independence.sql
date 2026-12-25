-- +goose Up
-- Independence measures (docs/learning-framework.md, step 7; brief of 23 Dec 2026, section 8). Assessing an activity
-- commits an activity_assessed event in analytics_processing_events, the outbox the mastery engine already has.
-- Python works the measures out from a learner's events and follow-ups, and Go keeps what it answers here: one row
-- for the learner saying when and with which calculation, and one for each learning outcome. They are a copy that
-- can be rebuilt from the events at any time; no grade or report reads them.
CREATE TABLE learner_independence (
    learner_id          bigint      PRIMARY KEY REFERENCES accounts_user(id) ON DELETE CASCADE,
    calculation_version text        NOT NULL,
    -- When the newest event counted occurred: what the copy is current to.
    source_watermark    timestamptz,
    events              integer     NOT NULL DEFAULT 0 CHECK (events >= 0),
    refreshed_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE learner_independence_outcomes (
    learner_id       bigint  NOT NULL REFERENCES learner_independence(learner_id) ON DELETE CASCADE,
    competency_id    bigint  NOT NULL REFERENCES curriculum_topiccompetency(id) ON DELETE CASCADE,
    -- How much assessed work there is on the outcome, by the support it was done with.
    evidence         jsonb   NOT NULL CHECK (jsonb_typeof(evidence) = 'object'),
    -- Each measure with its numerator, denominator, status and definition.
    measures         jsonb   NOT NULL CHECK (jsonb_typeof(measures) = 'object'),
    observed         boolean NOT NULL DEFAULT false,
    last_evidence_on date,
    PRIMARY KEY (learner_id, competency_id)
);
CREATE INDEX learner_independence_outcomes_competency ON learner_independence_outcomes (competency_id);

-- A learner's activity events are read together each time their measures are worked out.
CREATE INDEX analytics_processing_events_learner_type ON analytics_processing_events (learner_id, event_type, occurred_at);

-- +goose Down
DROP INDEX analytics_processing_events_learner_type;
DROP TABLE learner_independence_outcomes;
DROP TABLE learner_independence;
