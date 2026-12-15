-- +goose Up
-- The content development queue (docs/curriculum-cbc.md phase 7b; specification §58). A platform admin asks a teacher
-- Maple approved for the subject to write a kind of resource for a topic of the verified curriculum, for some of its
-- learning outcomes. The teacher answers with a Maple-wide library item placed on the topic, which waits for Maple's
-- academic review (6c) like any other; where the task stands is read from that item, never stored twice. A task is
-- open until its teacher declines it or an admin cancels it, with the reason; closed tasks are kept.
CREATE TABLE content_tasks (
    id                    bigserial   PRIMARY KEY,
    class_level_id        bigint      NOT NULL REFERENCES curriculum_classlevel(id) ON DELETE CASCADE,
    subject_id            bigint      NOT NULL REFERENCES curriculum_subject(id) ON DELETE CASCADE,
    topic_id              bigint      NOT NULL REFERENCES curriculum_topic(id) ON DELETE CASCADE,
    curriculum_version_id bigint      NOT NULL REFERENCES curriculum_curriculumversion(id) ON DELETE CASCADE,
    kind                  text        NOT NULL CHECK (kind IN ('books', 'notes', 'videos', 'assignments', 'assessments')),
    brief                 text        NOT NULL CHECK (char_length(brief) BETWEEN 10 AND 1000),
    due_on                date,
    assignee_id           bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    assigned_by           bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    item_id               uuid        REFERENCES resources_contentitem(id) ON DELETE SET NULL,
    status                text        NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'declined', 'cancelled')),
    closing_reason        text        NOT NULL DEFAULT '' CHECK (char_length(closing_reason) <= 500),
    closed_by             bigint      REFERENCES accounts_user(id) ON DELETE SET NULL,
    closed_at             timestamptz,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'open') = (closed_at IS NULL)),
    CHECK (status = 'open' OR char_length(closing_reason) >= 3)
);
CREATE INDEX content_tasks_class ON content_tasks (class_level_id, subject_id, topic_id, kind);
CREATE INDEX content_tasks_assignee ON content_tasks (assignee_id, status);
CREATE INDEX content_tasks_item ON content_tasks (item_id) WHERE item_id IS NOT NULL;

-- The learning outcomes a task must cover: the gap's, or some of them.
CREATE TABLE content_task_outcomes (
    task_id       bigint NOT NULL REFERENCES content_tasks(id) ON DELETE CASCADE,
    competency_id bigint NOT NULL REFERENCES curriculum_topiccompetency(id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, competency_id)
);

-- +goose Down
DROP TABLE content_task_outcomes;
DROP TABLE content_tasks;
