-- +goose Up
-- A class's recording is a film kept on Maple, chosen from a list or sent by the teacher, and no longer a web address
-- (Edwin, 2 January 2027). The film's fingerprint keeps one film sent twice from being stored, or counted, twice.
ALTER TABLE lessons_lessonrecording ADD COLUMN sha256 text NOT NULL DEFAULT '' CHECK (sha256 = '' OR length(sha256) = 64);
CREATE INDEX lessons_lessonrecording_sha256 ON lessons_lessonrecording (sha256) WHERE sha256 <> '';

-- +goose Down
DROP INDEX lessons_lessonrecording_sha256;
ALTER TABLE lessons_lessonrecording DROP COLUMN sha256;
