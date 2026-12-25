-- +goose Up
-- A teacher's assignment kept its topic, learning outcomes and rubric only inside builder_config, so marking, the
-- learner's pages and the Skill Tree could not read them. They are records from here on; builder_config stays as sent.

-- The learning outcomes an assignment is for.
CREATE TABLE assessment_outcomes (
    assessment_id BIGINT NOT NULL REFERENCES assessments_assessment (id) ON DELETE CASCADE,
    competency_id BIGINT NOT NULL REFERENCES curriculum_topiccompetency (id) ON DELETE CASCADE,
    PRIMARY KEY (assessment_id, competency_id)
);
CREATE INDEX assessment_outcomes_competency ON assessment_outcomes (competency_id);

-- The rubric it is marked with, line by line. A line may assess one of the assignment's outcomes: only then does a
-- mark on it say anything about that outcome.
CREATE TABLE assessment_rubric_lines (
    id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assessment_id BIGINT NOT NULL REFERENCES assessments_assessment (id) ON DELETE CASCADE,
    position      SMALLINT NOT NULL CHECK (position BETWEEN 1 AND 20),
    name          TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    description   TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    weight        NUMERIC(5, 2) NOT NULL CHECK (weight > 0 AND weight <= 100),
    levels        SMALLINT NOT NULL CHECK (levels BETWEEN 2 AND 6),
    competency_id BIGINT REFERENCES curriculum_topiccompetency (id) ON DELETE SET NULL,
    UNIQUE (assessment_id, position)
);
CREATE INDEX assessment_rubric_lines_competency ON assessment_rubric_lines (competency_id) WHERE competency_id IS NOT NULL;

-- The school term a piece of work belongs to: the one it is due in, or was set in when it has no due date. None when
-- its classes are not all one school's, or the day falls outside the school's terms.
-- +goose StatementBegin
CREATE FUNCTION assessment_term(work BIGINT) RETURNS BIGINT LANGUAGE sql STABLE AS $$
    WITH schools AS (
        SELECT DISTINCT c.institution_id
        FROM assessment_classes t
        LEFT JOIN teacher_class_spaces s ON s.id = t.space_id
        LEFT JOIN classes_class c ON c.id = COALESCE(t.class_id, s.class_id)
        WHERE t.assessment_id = work
    )
    SELECT t.id
    FROM assessments_assessment a
    JOIN schools s ON (SELECT count(*) FROM schools) = 1
    JOIN scheduling_academicterm t ON t.institution_id = s.institution_id
     AND (COALESCE(a.due_at, a.created_at) AT TIME ZONE 'Africa/Kampala')::date BETWEEN t.start_date AND t.end_date
    WHERE a.id = work
    ORDER BY t.start_date DESC, t.id
    LIMIT 1
$$;
-- +goose StatementEnd

-- Work already set. An id or a line that no longer fits is left out, never guessed.
UPDATE assessments_assessment a SET topic_id = t.id
FROM curriculum_topic t
WHERE a.topic_id IS NULL AND t.id::text = a.builder_config #>> '{curriculum,topic_id}';

UPDATE assessments_assessment a SET term_id = assessment_term(a.id)
WHERE a.term_id IS NULL AND assessment_term(a.id) IS NOT NULL;

INSERT INTO assessment_outcomes (assessment_id, competency_id)
SELECT DISTINCT a.id, c.id
FROM assessments_assessment a
CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(a.builder_config #> '{curriculum,outcome_ids}') = 'array'
                                                  THEN a.builder_config #> '{curriculum,outcome_ids}' ELSE '[]' END) AS chosen (id)
JOIN curriculum_topiccompetency c ON c.id::text = chosen.id AND c.topic_id = a.topic_id;

INSERT INTO assessment_rubric_lines (assessment_id, position, name, description, weight, levels)
SELECT id, row_number() OVER (PARTITION BY id ORDER BY place), name, description, weight, levels
FROM (
    SELECT a.id, r.place, left(btrim(r.line ->> 'criteria'), 200) AS name, left(btrim(COALESCE(r.line ->> 'description', '')), 1000) AS description,
           CASE WHEN jsonb_typeof(r.line -> 'weight') = 'number' THEN (r.line ->> 'weight')::numeric END AS weight,
           CASE WHEN jsonb_typeof(r.line -> 'levels') = 'number' THEN trunc((r.line ->> 'levels')::numeric) ELSE 4 END AS levels
    FROM assessments_assessment a
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a.builder_config -> 'rubric') = 'array'
                                                 THEN a.builder_config -> 'rubric' ELSE '[]' END) WITH ORDINALITY AS r (line, place)
    WHERE jsonb_typeof(r.line) = 'object' AND r.place <= 20
) kept
WHERE name <> '' AND weight BETWEEN 0.01 AND 100 AND levels BETWEEN 2 AND 6;

-- +goose Down
-- The topics and terms filled in stay: they are true of the work, and columns that were there before.
DROP FUNCTION assessment_term(BIGINT);
DROP TABLE assessment_rubric_lines;
DROP TABLE assessment_outcomes;
