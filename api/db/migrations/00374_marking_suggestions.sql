-- +goose Up
-- A suggested score for a hand-in is a record the server keeps (academic workflow audit of 24 Dec 2026, F-07). The
-- marking queue used to read ai_suggested_score from the learner's own answers_data, so a learner could hand in work
-- with a score on it. Nothing is copied from answers_data here: a value found there cannot be told from one a learner
-- wrote. Today the only writer is the design seeder, for the sample's pre-scored papers; an AI marking service, once
-- one is chosen, writes here and nowhere else. A suggestion is never a grade: grading_graderecord is written only when
-- the teacher saves.
CREATE TABLE marking_suggestions (
    submission_id   bigint      PRIMARY KEY REFERENCES assessments_submission(id) ON DELETE CASCADE,
    suggested_score integer     NOT NULL CHECK (suggested_score >= 0),
    -- Where the suggestion came from: 'sample' is the design seeder, 'ai' a marking service.
    source          text        NOT NULL CHECK (source IN ('sample', 'ai')),
    created_at      timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE marking_suggestions;
