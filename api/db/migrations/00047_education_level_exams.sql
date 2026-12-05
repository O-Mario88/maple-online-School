-- +goose Up
-- The national exam an education level prepares for, by its past paper board ("uneb-ple", as in past_papers
-- and practice_papers): the Subject Library shows a class the practice papers of that exam for each of its
-- subjects. Uganda's NCDC levels are registered here: Primary sits the PLE, Lower Secondary the UCE and
-- Advanced Secondary the UACE. A level with no row has no papers in its subjects. Re-running inserts nothing
-- twice.
CREATE TABLE education_level_exams (
    education_level_id bigint PRIMARY KEY REFERENCES curriculum_educationlevel(id) ON DELETE CASCADE,
    board              text   NOT NULL CHECK (board ~ '^[a-z0-9][a-z0-9-]{0,39}$')
);

INSERT INTO education_level_exams (education_level_id, board)
SELECT e.id, s.board
FROM (VALUES ('Primary', 'uneb-ple'), ('Lower Secondary', 'uneb-uce'), ('Advanced Secondary', 'uneb-uace')) AS s(level, board)
JOIN curriculum_educationlevel e ON e.name = s.level
JOIN curriculum_curriculumtrack t ON t.id = e.track_id AND t.name = 'NCDC'
JOIN curriculum_country c ON c.id = t.country_id AND c.code = 'UG'
ON CONFLICT (education_level_id) DO NOTHING;

-- +goose Down
DROP TABLE education_level_exams;
