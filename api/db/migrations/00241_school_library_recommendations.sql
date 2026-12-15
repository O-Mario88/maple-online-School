-- +goose Up
-- School admin › Library (docs/school-library.md, L2): a school recommends Maple's public resources to its classes.
-- The class's learners get each one in their library as reading their school recommended
-- (resources_contentassignment, assigned_by_type 'institution'); this records which classes the school chose.
CREATE TABLE school_library_recommendations (
    item_id        uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    class_id       bigint      NOT NULL REFERENCES classes_class(id) ON DELETE CASCADE,
    institution_id bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    recommended_by bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    recommended_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (item_id, class_id)
);
CREATE INDEX school_library_recommendations_school ON school_library_recommendations (institution_id, item_id);

-- +goose Down
DROP TABLE school_library_recommendations;
