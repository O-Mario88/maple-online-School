-- +goose Up
-- School Connect's Candidate step (Edwin's mockup 07, approved 19 Dec 2026): a guardian's consent to an exam
-- application comes from a parent linked to the learner, who is asked and answers in their own account; the
-- learner can no longer record it in the guardian details they type.
ALTER TABLE exam_registration_applications
    ADD COLUMN guardian_consent_requested_at timestamptz,
    ADD COLUMN guardian_consent_decision text CHECK (guardian_consent_decision IN ('approved', 'declined')),
    ADD COLUMN guardian_consent_by bigint REFERENCES accounts_user (id),
    ADD COLUMN guardian_consent_at timestamptz,
    ADD CONSTRAINT exam_registration_applications_consent_whole
        CHECK ((guardian_consent_decision IS NULL) = (guardian_consent_by IS NULL)
           AND (guardian_consent_decision IS NULL) = (guardian_consent_at IS NULL));
UPDATE exam_registration_applications SET guardian = guardian - 'consent' WHERE guardian ? 'consent';

-- +goose Down
ALTER TABLE exam_registration_applications
    DROP CONSTRAINT exam_registration_applications_consent_whole,
    DROP COLUMN guardian_consent_at,
    DROP COLUMN guardian_consent_by,
    DROP COLUMN guardian_consent_decision,
    DROP COLUMN guardian_consent_requested_at;
