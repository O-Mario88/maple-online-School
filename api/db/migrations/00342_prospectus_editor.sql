-- +goose Up
-- A school edits its prospectus (Edwin's School Connect mockup 18): a draft it sends to Maple, which alone puts it on
-- the public profile; files families can download; and results sent with the cohort's mean grade and evidence.

-- A resource is a PDF or a ZIP, larger than a picture or a voice note.
ALTER TABLE media_files DROP CONSTRAINT media_files_content_type_check;
ALTER TABLE media_files ADD CONSTRAINT media_files_content_type_check CHECK (content_type IN
    ('image/jpeg', 'image/png', 'image/webp', 'audio/mp4', 'audio/webm', 'audio/mpeg', 'audio/ogg', 'application/pdf', 'application/zip'));
ALTER TABLE media_files DROP CONSTRAINT media_files_size_bytes_check;
ALTER TABLE media_files ADD CONSTRAINT media_files_size_bytes_check CHECK (size_bytes >= 1 AND size_bytes <=
    CASE WHEN content_type IN ('application/pdf', 'application/zip') THEN 26214400 ELSE 5242880 END);

-- The files a school shares with anyone who opens its profile, in its own order.
CREATE TABLE network_resources (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_profiles (school_id) ON DELETE CASCADE,
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    media uuid NOT NULL REFERENCES media_files (id) ON DELETE RESTRICT,
    file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
    position smallint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id, title)
);
CREATE INDEX network_resources_media_idx ON network_resources (media);

-- What the school is preparing. The revision stops one person's save from undoing another's.
CREATE TABLE network_prospectus_drafts (
    school_id bigint PRIMARY KEY REFERENCES network_profiles (school_id) ON DELETE CASCADE,
    content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    saved_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    saved_at timestamptz NOT NULL DEFAULT now()
);

-- What was sent, as it was sent, and what Maple decided. A school has one waiting at a time.
CREATE TABLE network_prospectus_submissions (
    id bigserial PRIMARY KEY,
    school_id bigint NOT NULL REFERENCES network_profiles (school_id) ON DELETE CASCADE,
    content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object'),
    status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'returned')),
    note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
    submitted_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    submitted_at timestamptz NOT NULL DEFAULT now(),
    decided_by bigint REFERENCES accounts_user (id) ON DELETE SET NULL,
    decided_at timestamptz,
    CHECK ((status = 'submitted') = (decided_at IS NULL))
);
CREATE UNIQUE INDEX network_prospectus_submissions_waiting ON network_prospectus_submissions (school_id) WHERE status = 'submitted';
CREATE INDEX network_prospectus_submissions_school_idx ON network_prospectus_submissions (school_id, id DESC);

-- The cohort's mean grade as the board writes it, the share who went on to the next level, the evidence's own file
-- name, and why Maple sent results back. Results sent again before Maple decided replace the earlier ones.
ALTER TABLE network_result_submissions
    ADD COLUMN mean_grade text NOT NULL DEFAULT '' CHECK (length(mean_grade) <= 20),
    ADD COLUMN transition_pct numeric(4, 1) CHECK (transition_pct BETWEEN 0 AND 100),
    ADD COLUMN evidence_name text NOT NULL DEFAULT '' CHECK (length(evidence_name) <= 200),
    ADD COLUMN decision_note text NOT NULL DEFAULT '' CHECK (length(decision_note) <= 500);
ALTER TABLE network_result_submissions DROP CONSTRAINT network_result_submissions_decision_check;
ALTER TABLE network_result_submissions ADD CONSTRAINT network_result_submissions_decision_check
    CHECK (decision IN ('approved', 'rejected', 'replaced'));
-- A board without UNEB's O-level bands still has a number of candidates: the grades come together, or not at all.
ALTER TABLE network_result_submissions DROP CONSTRAINT network_result_submissions_grades;
ALTER TABLE network_result_submissions ADD CONSTRAINT network_result_submissions_grades CHECK (
    num_nulls(distinctions, credits, passes) = 3
    OR (num_nulls(candidates, distinctions, credits, passes) = 0
        AND distinctions + credits + passes <= candidates
        AND pass_rate = round(100.0 * (distinctions + credits + passes) / candidates)));

-- +goose Down
UPDATE network_result_submissions SET candidates = NULL WHERE distinctions IS NULL;
ALTER TABLE network_result_submissions DROP CONSTRAINT network_result_submissions_grades;
ALTER TABLE network_result_submissions ADD CONSTRAINT network_result_submissions_grades CHECK (
    num_nulls(candidates, distinctions, credits, passes) = 4
    OR (num_nulls(candidates, distinctions, credits, passes) = 0
        AND distinctions + credits + passes <= candidates
        AND pass_rate = round(100.0 * (distinctions + credits + passes) / candidates)));
UPDATE network_result_submissions SET decision = 'rejected' WHERE decision = 'replaced';
ALTER TABLE network_result_submissions DROP CONSTRAINT network_result_submissions_decision_check;
ALTER TABLE network_result_submissions ADD CONSTRAINT network_result_submissions_decision_check CHECK (decision IN ('approved', 'rejected'));
ALTER TABLE network_result_submissions DROP COLUMN decision_note, DROP COLUMN evidence_name, DROP COLUMN transition_pct, DROP COLUMN mean_grade;
DROP TABLE network_prospectus_submissions;
DROP TABLE network_prospectus_drafts;
DROP TABLE network_resources;
-- A file too large or of a kind the earlier rules refuse stays on record; new ones are refused again.
ALTER TABLE media_files DROP CONSTRAINT media_files_size_bytes_check;
ALTER TABLE media_files ADD CONSTRAINT media_files_size_bytes_check CHECK (size_bytes BETWEEN 1 AND 5242880) NOT VALID;
ALTER TABLE media_files DROP CONSTRAINT media_files_content_type_check;
ALTER TABLE media_files ADD CONSTRAINT media_files_content_type_check CHECK (content_type IN
    ('image/jpeg', 'image/png', 'image/webp', 'audio/mp4', 'audio/webm', 'audio/mpeg', 'audio/ogg', 'application/pdf')) NOT VALID;
