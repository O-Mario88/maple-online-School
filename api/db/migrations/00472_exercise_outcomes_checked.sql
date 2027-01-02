-- +goose Up
-- Who confirmed which learning outcome each of an exercise's questions practises, and when. Exercises written before an
-- outcome was asked for have none, and one is never guessed: until a person has read the questions it is unverified.
ALTER TABLE exercises
    ADD COLUMN outcomes_checked_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    ADD COLUMN outcomes_checked_at timestamptz;
CREATE INDEX exercises_outcomes_checked_by ON exercises (outcomes_checked_by) WHERE outcomes_checked_by IS NOT NULL;

ALTER TABLE resource_alignment_events DROP CONSTRAINT resource_alignment_events_resource_kind_check, DROP CONSTRAINT resource_alignment_events_action_check;
ALTER TABLE resource_alignment_events
    ADD CONSTRAINT resource_alignment_events_resource_kind_check CHECK (resource_kind IN ('items', 'papers', 'exercises')),
    ADD CONSTRAINT resource_alignment_events_action_check CHECK (action IN ('status', 'mapping_added', 'mapping_removed', 'outcomes'));

-- What the curriculum review lists: the resources and papers, and Maple's own exercises.
CREATE VIEW curriculum_review_scope AS
SELECT level_id, kind, ref, title, type, class_name, subject_name, status, paper_label, reviewed_at, mappings FROM resource_alignment_scope
UNION ALL
SELECT cl.level_id, 'exercises', e.id::text, e.title, 'exercise', cl.name::text, s.name::text,
       CASE WHEN e.outcomes_checked_at IS NULL THEN 'unverified' ELSE 'aligned' END, '', e.outcomes_checked_at, (e.outcome_id IS NOT NULL)::int::bigint
FROM exercises e JOIN curriculum_classlevel cl ON cl.id = e.class_level_id JOIN curriculum_subject s ON s.id = e.subject_id
WHERE e.origin = 'maple' AND e.status = 'published';

-- +goose Down
DROP VIEW curriculum_review_scope;
ALTER TABLE resource_alignment_events DROP CONSTRAINT resource_alignment_events_resource_kind_check, DROP CONSTRAINT resource_alignment_events_action_check;
-- What was kept of exercises stays; no more of it is taken.
ALTER TABLE resource_alignment_events
    ADD CONSTRAINT resource_alignment_events_resource_kind_check CHECK (resource_kind IN ('items', 'papers')) NOT VALID,
    ADD CONSTRAINT resource_alignment_events_action_check CHECK (action IN ('status', 'mapping_added', 'mapping_removed')) NOT VALID;
ALTER TABLE exercises DROP COLUMN outcomes_checked_by, DROP COLUMN outcomes_checked_at;
