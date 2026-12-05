-- +goose Up
-- Practical activities (docs/curriculum-cbc.md, phase 5c; specification §30, 77). A practical is an activity of kind
-- 'practical': it keeps the activity's class, subject, curriculum mapping, rubric and status. Its tasks are the
-- procedure and its materials what learners need; its brief adds the learning objectives, the preparation, the safety
-- precautions, whether a teacher must watch it done, and an alternative way for a learner who cannot do it as
-- written. A learner records observations, data, analysis and a conclusion. A supervised practical is assessed only
-- once a teacher records how they saw it carried out: in person or in a live lesson, never from a video alone.

ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_kind_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_kind_check CHECK (kind IN ('integration', 'project', 'practical'));

ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_evidence_kinds_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_evidence_kinds_check CHECK (evidence_kinds <@ ARRAY[
    'written_report', 'data_calculations', 'observations', 'recommended_solution', 'analysis', 'conclusion']::text[]);

ALTER TABLE competency_evidence DROP CONSTRAINT competency_evidence_source_kind_check;
ALTER TABLE competency_evidence ADD CONSTRAINT competency_evidence_source_kind_check
    CHECK (source_kind IN ('activity_of_integration', 'project', 'practical'));

CREATE TABLE practical_briefs (
    activity_id bigint PRIMARY KEY REFERENCES learning_activities(id) ON DELETE CASCADE,
    objectives  text[] NOT NULL DEFAULT '{}' CHECK (cardinality(objectives) <= 8),
    preparation text   NOT NULL DEFAULT '' CHECK (length(preparation) <= 2000),
    safety      text   NOT NULL DEFAULT '' CHECK (length(safety) <= 2000),
    supervision text   NOT NULL CHECK (supervision IN ('supervised', 'independent')),
    alternative text   NOT NULL DEFAULT '' CHECK (length(alternative) <= 2000)
);

-- How a teacher saw a learner carry out a practical. One per attempt; a later verification replaces it.
CREATE TABLE practical_verifications (
    attempt_id       bigint      PRIMARY KEY REFERENCES activity_attempts(id) ON DELETE CASCADE,
    method           text        NOT NULL CHECK (method IN ('in_person', 'live_lesson')),
    alternative_used boolean     NOT NULL DEFAULT false,
    note             text        NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
    verified_by      bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    verified_at      timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE practical_verifications;
DROP TABLE practical_briefs;
DELETE FROM competency_evidence WHERE source_kind = 'practical';
ALTER TABLE competency_evidence DROP CONSTRAINT competency_evidence_source_kind_check;
ALTER TABLE competency_evidence ADD CONSTRAINT competency_evidence_source_kind_check
    CHECK (source_kind IN ('activity_of_integration', 'project'));
DELETE FROM learning_activities WHERE kind = 'practical';
ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_evidence_kinds_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_evidence_kinds_check CHECK (evidence_kinds <@ ARRAY[
    'written_report', 'data_calculations', 'observations', 'recommended_solution']::text[]);
ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_kind_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_kind_check CHECK (kind IN ('integration', 'project'));
