-- +goose Up
-- An item a library reviewer approved for its class, topic and outcomes is reviewed for the curriculum by the same act
-- (acceptance audit A94), so its placement and reviewer are carried into Curriculum review instead of being asked for
-- twice. The review it came from is kept: what a person decides or maps in Curriculum review is never replaced.
ALTER TABLE resource_alignments ADD COLUMN library_review_id bigint REFERENCES library_item_reviews(id) ON DELETE SET NULL;
ALTER TABLE resource_curriculum_mappings ADD COLUMN library_review_id bigint REFERENCES library_item_reviews(id) ON DELETE SET NULL;

-- +goose StatementBegin
CREATE FUNCTION carry_library_approval(wanted uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    placed record;
    mapped bigint;
BEGIN
    SELECT p.curriculum_version_id AS version, i.class_level_id AS level, i.subject_id AS subject, i.topic_id AS topic,
           r.id AS review, r.reviewer_id AS reviewer, r.reviewed_at AS at
      INTO placed
      FROM library_item_placements p
      JOIN resources_contentitem i ON i.id = p.item_id
      JOIN library_item_reviews r ON r.id = p.approved_review_id
     WHERE p.item_id = wanted AND p.curriculum_version_id IS NOT NULL AND i.class_level_id IS NOT NULL
       AND i.subject_id IS NOT NULL AND i.topic_id IS NOT NULL;
    IF NOT FOUND
       OR EXISTS (SELECT 1 FROM resource_alignments a WHERE a.content_item_id = wanted AND a.library_review_id IS NULL)
       OR EXISTS (SELECT 1 FROM resource_curriculum_mappings m WHERE m.content_item_id = wanted AND m.library_review_id IS NULL) THEN
        RETURN;
    END IF;
    INSERT INTO resource_alignments (content_item_id, curriculum_version_id, status, reviewed_by, reviewed_at, library_review_id)
    VALUES (wanted, placed.version, 'aligned', placed.reviewer, placed.at, placed.review)
    ON CONFLICT (content_item_id) DO UPDATE SET curriculum_version_id = EXCLUDED.curriculum_version_id, status = EXCLUDED.status,
        reviewed_by = EXCLUDED.reviewed_by, reviewed_at = EXCLUDED.reviewed_at, library_review_id = EXCLUDED.library_review_id;
    DELETE FROM resource_curriculum_mappings WHERE content_item_id = wanted;
    INSERT INTO resource_curriculum_mappings (content_item_id, curriculum_version_id, class_level_id, subject_id, topic_id,
        part_kind, created_by, library_review_id)
    VALUES (wanted, placed.version, placed.level, placed.subject, placed.topic, 'whole', placed.reviewer, placed.review)
    RETURNING id INTO mapped;
    INSERT INTO resource_mapping_competencies (mapping_id, competency_id)
    SELECT mapped, o.competency_id FROM library_item_outcomes o
      JOIN curriculum_topiccompetency c ON c.id = o.competency_id AND c.topic_id = placed.topic AND c.curriculum_version_id = placed.version
     WHERE o.item_id = wanted;
END
$$;
-- +goose StatementEnd

SELECT carry_library_approval(item_id) FROM library_item_placements WHERE approved_review_id IS NOT NULL;

-- +goose Down
DROP FUNCTION carry_library_approval(uuid);
DELETE FROM resource_alignments WHERE library_review_id IS NOT NULL;
DELETE FROM resource_curriculum_mappings WHERE library_review_id IS NOT NULL;
ALTER TABLE resource_curriculum_mappings DROP COLUMN library_review_id;
ALTER TABLE resource_alignments DROP COLUMN library_review_id;
