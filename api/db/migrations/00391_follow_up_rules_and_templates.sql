-- What the teacher's activity form says should follow an activity, and forms kept to start from again (Edwin's
-- specification of 24 December 2026, sections 6 and 1).
--
-- A rule proposes; it never assigns. Once work is marked the teacher reads who meets it, with the reason, and
-- confirms. A follow-up is still one row of activity_follow_ups, checked as before.

-- +goose Up
CREATE TABLE activity_follow_up_rules (
    activity_id bigint      PRIMARY KEY REFERENCES learning_activities(id) ON DELETE CASCADE,
    -- The follow-up task it proposes; null while the teacher has not chosen one, or once the task is gone.
    task_id     bigint      REFERENCES learning_activities(id) ON DELETE SET NULL,
    purpose     text        NOT NULL CHECK (purpose IN ('transfer', 'reassessment', 'retention')),
    category    text        NOT NULL CHECK (category IN ('remedial', 'reinforcement', 'corrective', 'independent', 'transfer',
                                                         'retention', 'enrichment', 'collaborative')),
    receivers   text        NOT NULL CHECK (receivers IN ('manual', 'performance', 'recommended')),
    -- Proposes a learner whose marks are under this percentage; null for no such rule.
    below       smallint    CHECK (below BETWEEN 1 AND 100),
    rules       text[]      NOT NULL DEFAULT '{}' CHECK (rules <@ ARRAY['understanding', 'strategy', 'calculation', 'reflection',
                                                                       'part2', 'independent', 'repeated', 'proficient']),
    -- Whether a follow-up done well proposes a check again later.
    retention   boolean     NOT NULL DEFAULT false,
    updated_by  bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT activity_follow_up_rules_other_task CHECK (task_id <> activity_id)
);
CREATE INDEX activity_follow_up_rules_task ON activity_follow_up_rules (task_id) WHERE task_id IS NOT NULL;

-- A follow-up says which of the three it is; until now every one asked for transfer.
ALTER TABLE activity_follow_ups DROP CONSTRAINT activity_follow_ups_purpose_check,
    ADD CONSTRAINT activity_follow_ups_purpose_check CHECK (purpose IN ('transfer', 'reassessment', 'retention'));

-- A teacher's own forms, kept to start another activity from. A template is no activity: no learner ever meets one.
CREATE TABLE activity_templates (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_id   bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    title      text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    kind       text        NOT NULL CHECK (kind IN ('integration', 'project', 'practical')),
    form       jsonb       NOT NULL CHECK (jsonb_typeof(form) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_templates_owner ON activity_templates (owner_id, created_at DESC);

-- +goose Down
DROP TABLE activity_templates;
-- The older rule knows transfer alone and one live follow-up of it for a piece of work. A follow-up of another
-- purpose becomes one where the work has none; the learners' own work on the rest stays in activity_attempts.
UPDATE activity_follow_ups f SET purpose = 'transfer'
WHERE f.purpose <> 'transfer'
  AND NOT EXISTS (SELECT 1 FROM activity_follow_ups o WHERE o.source_attempt_id = f.source_attempt_id AND o.id <> f.id
                    AND o.status <> 'cancelled' AND (o.purpose = 'transfer' OR o.id < f.id));
DELETE FROM activity_follow_ups WHERE purpose <> 'transfer';
ALTER TABLE activity_follow_ups DROP CONSTRAINT activity_follow_ups_purpose_check,
    ADD CONSTRAINT activity_follow_ups_purpose_check CHECK (purpose IN ('transfer'));
DROP TABLE activity_follow_up_rules;
