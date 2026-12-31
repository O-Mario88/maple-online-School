-- Curriculum-first publishing and review of the library (migration 00067, internal/library/review*.go).

-- name: ClassTakesSubject :one
SELECT EXISTS (SELECT 1 FROM curriculum_subjectcombination
               WHERE class_level_id = sqlc.arg(class_level_id) AND subject_id = sqlc.arg(subject_id))::bool;

-- name: TopicOutcomeTotal :one
SELECT count(*)::bigint FROM curriculum_topiccompetency WHERE topic_id = sqlc.arg(topic_id);

-- name: ClassLevelVersion :one
-- The curriculum version a class's level is reviewed against: the active one (the one flagged active first, should
-- a level have two), else the newest approved.
SELECT cv.id FROM curriculum_classlevel cl
JOIN curriculum_curriculumversion cv ON cv.education_level_id = cl.level_id AND cv.status IN ('approved', 'active')
WHERE cl.id = sqlc.arg(class_level_id)
ORDER BY (cv.status = 'active') DESC, cv.is_active DESC, cv.id DESC LIMIT 1;

-- name: SaveItemPlacement :exec
-- Saving a placement always clears its approval: an approval covers the item as it was reviewed.
INSERT INTO library_item_placements (item_id, curriculum_version_id, supplementary_topic, approved_review_id)
VALUES (sqlc.arg(item_id), sqlc.narg(version_id), sqlc.arg(supplementary_topic), NULL)
ON CONFLICT (item_id) DO UPDATE SET curriculum_version_id = EXCLUDED.curriculum_version_id,
    supplementary_topic = EXCLUDED.supplementary_topic, approved_review_id = NULL;

-- name: ClearItemApproval :exec
UPDATE library_item_placements SET approved_review_id = NULL WHERE item_id = sqlc.arg(item_id);

-- name: ClearItemOutcomes :exec
DELETE FROM library_item_outcomes WHERE item_id = sqlc.arg(item_id);

-- name: AddItemOutcomes :exec
INSERT INTO library_item_outcomes (item_id, competency_id)
SELECT sqlc.arg(item_id), unnest(sqlc.arg(outcomes)::bigint[]) ON CONFLICT DO NOTHING;

-- name: ItemPlacements :many
SELECT p.item_id, p.supplementary_topic, COALESCE(cv.short_name, cv.display_name, '')::text AS version_name,
       (p.approved_review_id IS NOT NULL)::bool AS approved
FROM library_item_placements p
LEFT JOIN curriculum_curriculumversion cv ON cv.id = p.curriculum_version_id
WHERE p.item_id = ANY(sqlc.arg(ids)::uuid[]);

-- name: ItemOutcomes :many
SELECT o.item_id, tc.id, tc.description
FROM library_item_outcomes o JOIN curriculum_topiccompetency tc ON tc.id = o.competency_id
WHERE o.item_id = ANY(sqlc.arg(ids)::uuid[])
ORDER BY o.item_id, tc.id;

-- name: LatestItemReviews :many
SELECT DISTINCT ON (r.item_id) r.item_id, r.reviewed_as, r.decision, r.checks, r.note, r.reviewed_at,
       r.stage, r.score_conformity, r.score_content,
       COALESCE(NULLIF(u.full_name, ''), u.email, '')::text AS reviewer_name
FROM library_item_reviews r LEFT JOIN accounts_user u ON u.id = r.reviewer_id
WHERE r.item_id = ANY(sqlc.arg(ids)::uuid[])
ORDER BY r.item_id, r.id DESC;

-- name: AddItemReview :one
INSERT INTO library_item_reviews (item_id, reviewer_id, reviewed_as, decision, checks, note, stage, score_conformity, score_content)
VALUES (sqlc.arg(item_id), sqlc.arg(reviewer_id), sqlc.arg(reviewed_as), sqlc.arg(decision), sqlc.arg(checks)::text[], sqlc.arg(note),
        sqlc.narg(stage), sqlc.narg(score_conformity), sqlc.narg(score_content))
RETURNING id;

-- name: ApproveItemPlacement :exec
UPDATE library_item_placements SET approved_review_id = sqlc.arg(review_id) WHERE item_id = sqlc.arg(item_id);

-- name: CarryLibraryApproval :exec
-- The approved class, topic and outcomes become the item's curriculum review, unless a person has made one.
SELECT carry_library_approval(sqlc.arg(item_id)::uuid);

-- name: SchoolReviewsLibrary :one
SELECT EXISTS (SELECT 1 FROM school_library_review WHERE institution_id = sqlc.arg(school_id) AND required)::bool;

-- name: ReviewedLibraries :many
SELECT institution_id FROM school_library_review
WHERE required AND institution_id = ANY(sqlc.arg(school_ids)::bigint[])
ORDER BY institution_id;

-- name: SetSchoolLibraryReview :exec
INSERT INTO school_library_review (institution_id, required, set_by, set_at)
VALUES (sqlc.arg(school_id), sqlc.arg(required), sqlc.arg(set_by), now())
ON CONFLICT (institution_id) DO UPDATE SET required = EXCLUDED.required, set_by = EXCLUDED.set_by, set_at = now();

-- name: LibraryReviewSchools :many
-- The schools whose library the viewer reviews, with whether each reviews it and who decided.
SELECT i.id, i.name::text AS name, COALESCE(r.required, false)::bool AS required, r.set_at,
       COALESCE(NULLIF(u.full_name, ''), u.email, '')::text AS set_by_name
FROM institutions_institution i
LEFT JOIN school_library_review r ON r.institution_id = i.id
LEFT JOIN accounts_user u ON u.id = r.set_by
WHERE i.id = ANY(sqlc.arg(school_ids)::bigint[])
ORDER BY i.name, i.id;

-- name: LibraryReviewQueue :many
-- Items waiting for the viewer's decision, oldest first: Maple-wide items for an administrator, and items of the
-- schools they review for. Nobody reviews their own item.
SELECT i.id FROM resources_contentitem i
WHERE i.publication_status = 'under_review' AND i.archived_at IS NULL AND i.uploaded_by_id <> sqlc.arg(viewer_id)
  AND ((sqlc.arg(is_admin)::boolean AND i.visibility_scope = 'global')
       OR (i.visibility_scope = 'institution' AND i.owner_institution_id = ANY(sqlc.arg(school_ids)::bigint[])))
ORDER BY i.updated_at, i.id
LIMIT 200;
