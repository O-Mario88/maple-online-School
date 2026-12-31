-- +goose Up
-- Past papers that say what they are (audit of 24 December 2026, F-26 and F-46). A practice paper records where it came
-- from and by what right Maple holds it, and none is called official without both. A paper made to show the design is
-- labelled a sample. Each question is tied to a curriculum topic, where Maple holds that topic, so what a learner shows
-- on it reaches their Skill Tree. A teacher may set a paper to be sat once, timed.
ALTER TABLE practice_papers
    ADD COLUMN source text NOT NULL DEFAULT '' CHECK (length(source) <= 500),
    ADD COLUMN permitted_use text NOT NULL DEFAULT 'unrecorded'
        CHECK (permitted_use IN ('unrecorded', 'maple_original', 'permission', 'licence')),
    DROP CONSTRAINT practice_papers_label_check,
    ADD CONSTRAINT practice_papers_label_check CHECK (label IS NULL OR label IN
        ('unclassified', 'cbc', 'legacy', 'topic_practice', 'school', 'maple_practice', 'official_uneb', 'sample'));
-- None was recorded as official with a source, since there was nowhere to record one.
UPDATE practice_papers SET label = 'unclassified' WHERE label = 'official_uneb';
ALTER TABLE practice_papers ADD CONSTRAINT practice_papers_official_check
    CHECK (label IS DISTINCT FROM 'official_uneb' OR (source <> '' AND permitted_use IN ('permission', 'licence')));

ALTER TABLE past_papers
    DROP CONSTRAINT past_papers_paper_label_check,
    ADD CONSTRAINT past_papers_paper_label_check CHECK (paper_label IN
        ('unclassified', 'cbc', 'legacy', 'topic_practice', 'school', 'maple_practice', 'official_uneb', 'sample'));

-- What a practice paper is called: its own label, else the one the curriculum review gave its sitting's past paper. The
-- review does not record a source, so a paper without one is not called official on its word.
-- +goose StatementBegin
CREATE FUNCTION practice_paper_label(which bigint) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN l.label = 'official_uneb' AND (p.source = '' OR p.permitted_use NOT IN ('permission', 'licence'))
                THEN 'unclassified' ELSE l.label END
    FROM practice_papers p
    CROSS JOIN LATERAL (SELECT COALESCE(p.label, (SELECT pp.paper_label FROM past_papers pp
        WHERE pp.board = p.board AND pp.subject = p.subject AND pp.year = p.year LIMIT 1), 'unclassified') AS label) l
    WHERE p.id = which
$$;
-- +goose StatementEnd

ALTER TABLE practice_questions ADD COLUMN topic_id bigint REFERENCES curriculum_topic (id) ON DELETE SET NULL;
CREATE INDEX practice_questions_topic ON practice_questions (topic_id) WHERE topic_id IS NOT NULL;
-- Until now a question was on the topic its own title named, in its paper's subject and curriculum.
UPDATE practice_questions q SET topic_id = (
    SELECT t.id FROM practice_papers p
    JOIN curriculum_subject s ON lower(s.name) = lower(p.subject_name)
    JOIN curriculum_topic t ON t.subject_id = s.id AND lower(t.name) = lower(q.topic ->> 'title')
    JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
    JOIN curriculum_educationlevel el ON el.id = cl.level_id
    WHERE p.id = q.paper_id AND (p.curriculum_neutral OR el.track_id = p.curriculum_id)
    ORDER BY t.id LIMIT 1);

ALTER TABLE study_recommendations ADD COLUMN timed boolean NOT NULL DEFAULT false;

-- Practice a learner had left part-way when the paper was set to be timed. It makes room for the timed sitting, and is
-- neither gone (they have seen some of the answers) nor handed in (its marks are not a result).
ALTER TABLE practice_attempts ADD COLUMN set_aside boolean NOT NULL DEFAULT false;
DROP INDEX practice_attempts_one_unfinished;
CREATE UNIQUE INDEX practice_attempts_one_unfinished ON practice_attempts (user_id, paper_id) WHERE NOT completed AND NOT set_aside;

-- +goose Down
-- The table before had room for one unfinished sitting only.
DELETE FROM practice_attempts WHERE set_aside;
DROP INDEX practice_attempts_one_unfinished;
ALTER TABLE practice_attempts DROP COLUMN set_aside;
CREATE UNIQUE INDEX practice_attempts_one_unfinished ON practice_attempts (user_id, paper_id) WHERE NOT completed;
ALTER TABLE study_recommendations DROP COLUMN timed;
ALTER TABLE practice_questions DROP COLUMN topic_id;
DROP FUNCTION practice_paper_label(bigint);
UPDATE past_papers SET paper_label = 'unclassified' WHERE paper_label = 'sample';
ALTER TABLE past_papers
    DROP CONSTRAINT past_papers_paper_label_check,
    ADD CONSTRAINT past_papers_paper_label_check CHECK (paper_label IN
        ('unclassified', 'cbc', 'legacy', 'topic_practice', 'school', 'maple_practice', 'official_uneb'));
UPDATE practice_papers SET label = NULL WHERE label = 'sample';
ALTER TABLE practice_papers
    DROP CONSTRAINT practice_papers_official_check,
    DROP COLUMN source,
    DROP COLUMN permitted_use,
    DROP CONSTRAINT practice_papers_label_check,
    ADD CONSTRAINT practice_papers_label_check CHECK (label IS NULL OR label IN
        ('unclassified', 'cbc', 'legacy', 'topic_practice', 'school', 'maple_practice', 'official_uneb'));
