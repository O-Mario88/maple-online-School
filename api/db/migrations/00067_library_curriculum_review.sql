-- +goose Up
-- Curriculum-first publishing and review of the library (docs/curriculum-cbc.md phase 6c, specification §44–46).
-- An item for a school's library or all of Maple is placed on the curriculum before it is published; the class,
-- subject and official topic stay on resources_contentitem, and these tables add the rest.

-- Where an item fits beyond its class, subject and topic: the curriculum version of the class's level when it was
-- placed, a supplementary topic its author names when no official topic fits (never both), and the review that
-- approved it. Changing the item clears approved_review_id, so an approval label always rests on a review of what
-- learners now see.
CREATE TABLE library_item_placements (
    item_id               uuid   PRIMARY KEY REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    curriculum_version_id bigint REFERENCES curriculum_curriculumversion (id) ON DELETE SET NULL,
    supplementary_topic   text   NOT NULL DEFAULT '' CHECK (char_length(supplementary_topic) <= 120),
    approved_review_id    bigint
);

-- The topic's learning outcomes an item covers.
CREATE TABLE library_item_outcomes (
    item_id       uuid   NOT NULL REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    competency_id bigint NOT NULL REFERENCES curriculum_topiccompetency (id) ON DELETE CASCADE,
    PRIMARY KEY (item_id, competency_id)
);

-- Every review decision, kept: for the school (its headteacher, deputy or director of studies) or for Maple (an
-- administrator), approved with every check confirmed, or changes requested with a note and the checks that passed.
CREATE TABLE library_item_reviews (
    id          bigserial   PRIMARY KEY,
    item_id     uuid        NOT NULL REFERENCES resources_contentitem (id) ON DELETE CASCADE,
    reviewer_id bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    reviewed_as text        NOT NULL CHECK (reviewed_as IN ('school', 'maple')),
    decision    text        NOT NULL CHECK (decision IN ('approved', 'changes_requested')),
    checks      text[]      NOT NULL DEFAULT '{}',
    note        text        NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
    reviewed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX library_item_reviews_item ON library_item_reviews (item_id, id DESC);

ALTER TABLE library_item_placements
    ADD CONSTRAINT library_item_placements_approved_review
    FOREIGN KEY (approved_review_id) REFERENCES library_item_reviews (id) ON DELETE SET NULL;

-- Whether a school reviews its library before learners see it. A school without a row does not, as before.
CREATE TABLE school_library_review (
    institution_id bigint      PRIMARY KEY REFERENCES institutions_institution (id) ON DELETE CASCADE,
    required       boolean     NOT NULL,
    set_by         bigint      REFERENCES accounts_user (id) ON DELETE SET NULL,
    set_at         timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE school_library_review;
ALTER TABLE library_item_placements DROP CONSTRAINT library_item_placements_approved_review;
DROP TABLE library_item_reviews;
DROP TABLE library_item_outcomes;
DROP TABLE library_item_placements;
