-- The content development queue (migration 00071, docs/curriculum-cbc.md phase 7b; specification §58). Gaps are worked
-- out from the coverage matrix (coverage.sql); these queries keep the tasks. Where a task stands is read from the
-- library item that answers it and that item's academic review (6c), never stored here.

-- name: QualifiedContentTeachers :many
-- Teachers Maple approved to teach whose application lists the subject, with their levels and open tasks; one of them
-- when user_id is given. A subject counts under any of its boards' names (Principal Mathematics is Mathematics).
SELECT u.id, u.full_name::text AS full_name,
       ARRAY(SELECT jsonb_array_elements_text(COALESCE(ta.answers -> 'levels', '[]'::jsonb)))::text[] AS levels,
       (SELECT count(*) FROM content_tasks ct WHERE ct.assignee_id = u.id AND ct.status = 'open')::bigint AS open_tasks
FROM accounts_user u
JOIN teacher_applications ta ON ta.user_id = u.id AND ta.status = 'approved'
WHERE u.role = 'teacher' AND u.is_active AND u.verified_at IS NOT NULL
  AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(ta.answers -> 'subjects', '[]'::jsonb)) s
              WHERE subject_family(s) = subject_family(sqlc.arg(subject_name)::text))
  AND (sqlc.narg(user_id)::bigint IS NULL OR u.id = sqlc.narg(user_id))
ORDER BY full_name, u.id;

-- name: ContentTasks :many
-- Tasks, newest first: one by id, a class's, a teacher's or a topic's. Each carries its item when the item still
-- answers it (Maple-wide and not archived), whether that item's placement is approved, and the item's latest review.
SELECT t.id, t.class_level_id, cl.name::text AS class_name, t.subject_id, s.name::text AS subject_name,
       t.topic_id, tp.name::text AS topic_name, t.kind, t.book, t.brief, t.due_on, t.status, t.closing_reason, t.closed_at,
       t.created_at, t.assignee_id, COALESCE(a.full_name, '')::text AS assignee_name, t.assigned_by,
       COALESCE(b.full_name, '')::text AS assigned_by_name, COALESCE(c.full_name, '')::text AS closed_by_name,
       COALESCE(i.id::text, '')::text AS item_id, COALESCE(i.title, '')::text AS item_title,
       COALESCE(i.content_type, '')::text AS item_type, COALESCE(i.publication_status, '')::text AS item_status,
       (p.approved_review_id IS NOT NULL)::bool AS item_approved,
       COALESCE(r.decision, '')::text AS review_decision, COALESCE(r.note, '')::text AS review_note,
       COALESCE(ru.full_name, '')::text AS reviewer_name, r.reviewed_at
FROM content_tasks t
JOIN curriculum_classlevel cl ON cl.id = t.class_level_id
JOIN curriculum_subject s ON s.id = t.subject_id
JOIN curriculum_topic tp ON tp.id = t.topic_id
LEFT JOIN accounts_user a ON a.id = t.assignee_id
LEFT JOIN accounts_user b ON b.id = t.assigned_by
LEFT JOIN accounts_user c ON c.id = t.closed_by
LEFT JOIN resources_contentitem i ON i.id = t.item_id AND i.archived_at IS NULL AND i.visibility_scope = 'global'
LEFT JOIN library_item_placements p ON p.item_id = i.id
LEFT JOIN LATERAL (
    SELECT lr.decision, lr.note, lr.reviewer_id, lr.reviewed_at FROM library_item_reviews lr
    WHERE lr.item_id = i.id ORDER BY lr.id DESC LIMIT 1
) r ON true
LEFT JOIN accounts_user ru ON ru.id = r.reviewer_id
WHERE (sqlc.narg(id)::bigint IS NULL OR t.id = sqlc.narg(id))
  AND (sqlc.narg(class_level_id)::bigint IS NULL OR t.class_level_id = sqlc.narg(class_level_id))
  AND (sqlc.narg(assignee_id)::bigint IS NULL OR t.assignee_id = sqlc.narg(assignee_id))
  AND (sqlc.narg(topic_id)::bigint IS NULL OR t.topic_id = sqlc.narg(topic_id))
ORDER BY t.created_at DESC, t.id DESC;

-- name: ContentTaskOutcomes :many
SELECT o.task_id, tc.id, COALESCE(tc.code, '')::text AS code, tc.description::text AS description
FROM content_task_outcomes o
JOIN curriculum_topiccompetency tc ON tc.id = o.competency_id
WHERE o.task_id = ANY(sqlc.arg(task_ids)::bigint[])
ORDER BY o.task_id, tc.id;

-- name: CreateContentTask :one
INSERT INTO content_tasks (class_level_id, subject_id, topic_id, curriculum_version_id, kind, book, brief, due_on, assignee_id, assigned_by)
VALUES (sqlc.arg(class_level_id), sqlc.arg(subject_id), sqlc.arg(topic_id), sqlc.arg(curriculum_version_id), sqlc.arg(kind),
        sqlc.arg(book), sqlc.arg(brief), sqlc.narg(due_on), sqlc.arg(assignee_id), sqlc.arg(assigned_by))
RETURNING id;

-- name: AddContentTaskOutcomes :exec
INSERT INTO content_task_outcomes (task_id, competency_id)
SELECT sqlc.arg(task_id)::bigint, unnest(sqlc.arg(outcome_ids)::bigint[]);

-- name: LockTopicForTasks :exec
-- Serialises assigning work on one topic, so two admins never open two tasks on the same kind.
SELECT id FROM curriculum_topic WHERE id = sqlc.arg(topic_id) FOR UPDATE;

-- name: AnswerContentTask :execrows
UPDATE content_tasks SET item_id = sqlc.arg(item_id)::uuid, updated_at = now()
WHERE id = sqlc.arg(id) AND status = 'open';

-- name: CloseContentTask :execrows
UPDATE content_tasks SET status = sqlc.arg(status), closing_reason = sqlc.arg(reason), closed_by = sqlc.arg(closed_by),
       closed_at = now(), updated_at = now()
WHERE id = sqlc.arg(id) AND status = 'open';

-- name: ContentTaskCandidates :many
-- A teacher's Maple-wide items on a topic that could answer a task: not archived, sent for review or published, and
-- not answering another open task.
SELECT i.id::text AS id, i.title::text AS title, i.content_type::text AS content_type, i.publication_status::text AS publication_status
FROM resources_contentitem i
WHERE i.uploaded_by_id = sqlc.arg(user_id) AND i.topic_id = sqlc.arg(topic_id) AND i.visibility_scope = 'global'
  AND i.archived_at IS NULL AND i.publication_status IN ('under_review', 'published', 'rejected')
  AND NOT EXISTS (SELECT 1 FROM content_tasks ct WHERE ct.item_id = i.id AND ct.status = 'open' AND ct.id <> sqlc.arg(task_id))
ORDER BY i.updated_at DESC;
