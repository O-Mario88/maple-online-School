-- +goose Up
-- New work is tied to a curriculum in use, never to an edition that was replaced (audit of 24 December 2026, C02).
-- Work already started keeps the topics, outcomes and rubric it was set with.
-- +goose StatementBegin
CREATE FUNCTION curriculum_topic_in_use(topic bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT NOT EXISTS (SELECT 1 FROM curriculum_topic t JOIN curriculum_curriculumversion v ON v.id = t.version_id
                       WHERE t.id = topic AND v.status = 'archived')
$$;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE FUNCTION curriculum_outcome_in_use(outcome bigint) RETURNS boolean LANGUAGE sql STABLE AS $$
    SELECT NOT EXISTS (SELECT 1 FROM curriculum_topiccompetency o JOIN curriculum_curriculumversion v ON v.id = o.curriculum_version_id
                       WHERE o.id = outcome AND v.status = 'archived')
$$;
-- +goose StatementEnd

-- +goose Down
DROP FUNCTION curriculum_outcome_in_use(bigint);
DROP FUNCTION curriculum_topic_in_use(bigint);
