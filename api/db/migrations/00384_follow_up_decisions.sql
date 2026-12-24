-- +goose Up
-- What the teacher decides once a follow-up task is assessed (Edwin's marking workspace of 24 December 2026,
-- section 12, the teacher's decisions): one of six, kept with who decided and when. It is a record of the decision;
-- what each one then sets in motion is the teacher's next step on the page.
ALTER TABLE activity_follow_ups
    ADD COLUMN decision text NOT NULL DEFAULT ''
        CHECK (decision IN ('', 'confirm_proficiency', 'schedule_retention', 'continue_intervention', 'assign_advanced',
                            'individual_support', 'request_evidence')),
    ADD COLUMN decided_by bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    ADD COLUMN decided_at timestamptz,
    ADD CONSTRAINT activity_follow_ups_decided CHECK ((decision <> '') = (decided_at IS NOT NULL));

-- +goose Down
ALTER TABLE activity_follow_ups
    DROP CONSTRAINT activity_follow_ups_decided,
    DROP COLUMN decided_at,
    DROP COLUMN decided_by,
    DROP COLUMN decision;
