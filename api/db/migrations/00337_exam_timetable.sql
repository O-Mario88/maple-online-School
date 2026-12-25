-- +goose Up
-- The confirmation page (Edwin's School Connect mockup 14): a sitting's published timetable, one row for each paper,
-- as Maple's administrators checked it against the board's notice. Times are the exam centres' own, East African Time.
CREATE TABLE national_exam_papers (
    id bigserial PRIMARY KEY,
    exam_code text NOT NULL REFERENCES national_exam_types (code),
    exam_year smallint NOT NULL CHECK (exam_year BETWEEN 2020 AND 2100),
    -- The curriculum's code of the subject, so a candidate sees the papers of the subjects they chose.
    subject_code text NOT NULL CHECK (subject_code ~ '^[A-Z]{2,8}$'),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    sits_on date NOT NULL,
    starts_at time NOT NULL,
    minutes smallint NOT NULL CHECK (minutes BETWEEN 10 AND 600),
    source_url text NOT NULL CHECK (source_url ~ '^https://'),
    verified_on date NOT NULL,
    verified_by bigint NOT NULL REFERENCES accounts_user (id),
    UNIQUE (exam_code, exam_year, subject_code, name)
);
CREATE INDEX national_exam_papers_verified_by_idx ON national_exam_papers (verified_by);

-- +goose Down
DROP TABLE national_exam_papers;
