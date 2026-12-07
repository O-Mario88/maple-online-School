-- +goose Up
-- N6c (docs/curriculum-ncdc.md section 12): Maple's books are reviewed in four stages after NCDC's Material
-- Development Process: subject review, quality assurance, design and layout, then final approval. A learner's book or
-- teacher's guide for all of Maple has the stage it waits at or last passed; each review records the stage it decided
-- and, at quality assurance, the chapter's score out of 100 (40 for conformity, 60 for content and presentation).
CREATE TABLE library_book_stages (
    item_id uuid        PRIMARY KEY REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    stage   text        NOT NULL CHECK (stage IN ('subject_review', 'quality_assurance', 'design_layout', 'final_approval')),
    since   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE library_item_reviews
    ADD COLUMN stage text CHECK (stage IN ('subject_review', 'quality_assurance', 'design_layout', 'final_approval')),
    ADD COLUMN score_conformity smallint CHECK (score_conformity BETWEEN 0 AND 40),
    ADD COLUMN score_content smallint CHECK (score_content BETWEEN 0 AND 60),
    ADD CONSTRAINT library_item_reviews_score CHECK (
        (score_conformity IS NULL) = (score_content IS NULL) AND (score_conformity IS NULL OR stage = 'quality_assurance'));

-- Maple's earlier one review of its books reads as final approval; a book already published stands there, and one
-- waiting or returned starts at subject review.
UPDATE library_item_reviews r SET stage = 'final_approval'
FROM resources_contentitem i
WHERE r.item_id = i.id AND r.reviewed_as = 'maple' AND i.visibility_scope = 'global' AND i.content_type IN ('textbook', 'teacher_guide');

INSERT INTO library_book_stages (item_id, stage)
SELECT id, CASE WHEN publication_status = 'published' THEN 'final_approval' ELSE 'subject_review' END
FROM resources_contentitem
WHERE visibility_scope = 'global' AND content_type IN ('textbook', 'teacher_guide');

-- +goose Down
ALTER TABLE library_item_reviews
    DROP CONSTRAINT library_item_reviews_score,
    DROP COLUMN score_content,
    DROP COLUMN score_conformity,
    DROP COLUMN stage;
DROP TABLE library_book_stages;
