-- +goose Up
-- The assignment workspace keeps what a learner handed in as it was at that moment, each time they hand it in.
ALTER TABLE learner_work_submissions
    ADD COLUMN content jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN upload_ids bigint[] NOT NULL DEFAULT '{}';
CREATE INDEX learner_work_submissions_learner ON learner_work_submissions (learner_user_id, assignment_ref, id DESC);
CREATE INDEX learner_work_submissions_uploads ON learner_work_submissions USING gin (upload_ids);

-- A file taken out of the work after it was handed in stays with that hand-in; removed_at only hides it from the work.
ALTER TABLE learner_assignment_uploads ADD COLUMN removed_at timestamptz;

-- Where a resource opens: a page of the app, or a stored file.
ALTER TABLE learner_assignment_resources ADD COLUMN href text NOT NULL DEFAULT '';

-- A worksheet is a stored PDF.
ALTER TABLE site_assets DROP CONSTRAINT site_assets_content_type_check;
ALTER TABLE site_assets ADD CONSTRAINT site_assets_content_type_check
    CHECK (content_type = ANY (ARRAY['image/png'::text, 'image/jpeg'::text, 'image/webp'::text, 'application/pdf'::text]));

-- +goose Down
DELETE FROM site_assets WHERE content_type = 'application/pdf';
ALTER TABLE site_assets DROP CONSTRAINT site_assets_content_type_check;
ALTER TABLE site_assets ADD CONSTRAINT site_assets_content_type_check
    CHECK (content_type = ANY (ARRAY['image/png'::text, 'image/jpeg'::text, 'image/webp'::text]));
ALTER TABLE learner_assignment_resources DROP COLUMN href;
DELETE FROM learner_assignment_uploads WHERE removed_at IS NOT NULL;
ALTER TABLE learner_assignment_uploads DROP COLUMN removed_at;
ALTER TABLE learner_work_submissions DROP COLUMN upload_ids, DROP COLUMN content;
