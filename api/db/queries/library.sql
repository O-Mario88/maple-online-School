-- The library (playbook section 5): one store for notes, books, videos,
-- past papers and links. Go owns writes to these tables.
--
-- Who sees an item:
--   * its uploader, always;
--   * leaders of the owning school, always;
--   * Maple administrators, for platform-wide items (to moderate them);
--   * everyone else, once published: platform-wide items, their schools'
--     items, and items shared with a class they teach, lead or attend.
--   * a teacher's guide carries the answers, so learners and parents never
--     see one (docs/curriculum-ncdc.md, N6b).

-- name: MemberSchoolIDs :many
SELECT DISTINCT institution_id
FROM institutions_institutionmembership
WHERE user_id = $1 AND status = 'active';

-- name: ViewerClassIDs :many
-- Classes the viewer teaches, leads (through their school) or attends
-- (themselves or an approved child).
SELECT c.id FROM classes_class c
WHERE c.teacher_id = sqlc.arg(viewer_id)
   OR c.institution_id = ANY(sqlc.arg(leader_schools)::bigint[])
   OR EXISTS (SELECT 1 FROM classes_classenrollment e
              WHERE e.enrolled_class_id = c.id AND e.status = 'active'
                AND e.student_id = ANY(sqlc.arg(learner_ids)::bigint[]));

-- name: CountLibraryItems :one
SELECT count(*)
FROM resources_contentitem i
WHERE (i.uploaded_by_id = sqlc.arg(viewer_id)
       OR i.owner_institution_id = ANY(sqlc.arg(leader_schools)::bigint[])
       OR (sqlc.arg(is_admin)::boolean AND i.visibility_scope = 'global')
       OR (i.publication_status = 'published' AND (
             i.visibility_scope = 'global'
             OR (i.visibility_scope = 'institution' AND i.owner_institution_id = ANY(sqlc.arg(member_schools)::bigint[]))
             OR (i.visibility_scope = 'class' AND EXISTS (
                   SELECT 1 FROM resources_contentvisibilityrule r
                   WHERE r.content_item_id = i.id AND r.target_class_id = ANY(sqlc.arg(class_ids)::bigint[]))))))
  AND i.archived_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM library_files nf WHERE nf.item_id = i.id AND nf.content_type <> 'application/pdf')
  AND (sqlc.arg(sees_guides)::boolean OR i.content_type <> 'teacher_guide')
  AND (sqlc.narg(search)::text IS NULL OR i.title ILIKE sqlc.narg(search) OR i.description ILIKE sqlc.narg(search))
  AND (sqlc.narg(content_type)::text IS NULL OR i.content_type = sqlc.narg(content_type))
  AND (sqlc.narg(subject_id)::bigint IS NULL OR i.subject_id = sqlc.narg(subject_id))
  AND (sqlc.narg(topic_id)::bigint IS NULL OR i.topic_id = sqlc.narg(topic_id))
  AND (sqlc.narg(class_level_id)::bigint IS NULL OR i.class_level_id = sqlc.narg(class_level_id))
  AND (sqlc.narg(status)::text IS NULL OR i.publication_status = sqlc.narg(status))
  AND (NOT sqlc.arg(mine_only)::boolean OR i.uploaded_by_id = sqlc.arg(viewer_id))
  AND (sqlc.narg(ids)::uuid[] IS NULL OR i.id = ANY(sqlc.narg(ids)::uuid[]));

-- name: CountLibrarySubjects :many
-- What the viewer may see in each subject of a class level, by content type: the same rules as the list.
SELECT i.class_level_id::bigint AS level_id, i.subject_id::bigint AS subject_id, i.content_type, count(*) AS items
FROM (SELECT DISTINCT unnest(sqlc.arg(level_ids)::bigint[]) AS level_id, unnest(sqlc.arg(subject_ids)::bigint[]) AS subject_id) place
JOIN resources_contentitem i ON i.class_level_id = place.level_id AND i.subject_id = place.subject_id
WHERE (i.uploaded_by_id = sqlc.arg(viewer_id)
       OR i.owner_institution_id = ANY(sqlc.arg(leader_schools)::bigint[])
       OR (sqlc.arg(is_admin)::boolean AND i.visibility_scope = 'global')
       OR (i.publication_status = 'published' AND (
             i.visibility_scope = 'global'
             OR (i.visibility_scope = 'institution' AND i.owner_institution_id = ANY(sqlc.arg(member_schools)::bigint[]))
             OR (i.visibility_scope = 'class' AND EXISTS (
                   SELECT 1 FROM resources_contentvisibilityrule r
                   WHERE r.content_item_id = i.id AND r.target_class_id = ANY(sqlc.arg(class_ids)::bigint[]))))))
  AND i.archived_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM library_files nf WHERE nf.item_id = i.id AND nf.content_type <> 'application/pdf')
  AND (sqlc.arg(sees_guides)::boolean OR i.content_type <> 'teacher_guide')
GROUP BY 1, 2, 3;

-- name: ListLibraryItems :many
SELECT i.id, i.title, i.description, i.content_type, i.owner_type, i.visibility_scope, i.publication_status,
       i.moderation_status, i.rejection_reason, EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id) AS has_file, i.external_url, i.duration_seconds, i.language,
       i.is_featured, i.created_at, i.updated_at, i.published_at, i.class_level_id, i.owner_institution_id,
       i.subject_id, i.topic_id, i.uploaded_by_id, u.full_name AS uploader_name,
       COALESCE(s.name, '')::text AS subject_name, COALESCE(t.name, '')::text AS topic_name,
       COALESCE(cl.name, '')::text AS class_level_name, COALESCE(i.thumbnail, '')::text AS thumbnail
FROM resources_contentitem i
JOIN accounts_user u ON u.id = i.uploaded_by_id
LEFT JOIN curriculum_subject s ON s.id = i.subject_id
LEFT JOIN curriculum_topic t ON t.id = i.topic_id
LEFT JOIN curriculum_classlevel cl ON cl.id = i.class_level_id
WHERE (i.uploaded_by_id = sqlc.arg(viewer_id)
       OR i.owner_institution_id = ANY(sqlc.arg(leader_schools)::bigint[])
       OR (sqlc.arg(is_admin)::boolean AND i.visibility_scope = 'global')
       OR (i.publication_status = 'published' AND (
             i.visibility_scope = 'global'
             OR (i.visibility_scope = 'institution' AND i.owner_institution_id = ANY(sqlc.arg(member_schools)::bigint[]))
             OR (i.visibility_scope = 'class' AND EXISTS (
                   SELECT 1 FROM resources_contentvisibilityrule r
                   WHERE r.content_item_id = i.id AND r.target_class_id = ANY(sqlc.arg(class_ids)::bigint[]))))))
  AND i.archived_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM library_files nf WHERE nf.item_id = i.id AND nf.content_type <> 'application/pdf')
  AND (sqlc.arg(sees_guides)::boolean OR i.content_type <> 'teacher_guide')
  AND (sqlc.narg(search)::text IS NULL OR i.title ILIKE sqlc.narg(search) OR i.description ILIKE sqlc.narg(search))
  AND (sqlc.narg(content_type)::text IS NULL OR i.content_type = sqlc.narg(content_type))
  AND (sqlc.narg(subject_id)::bigint IS NULL OR i.subject_id = sqlc.narg(subject_id))
  AND (sqlc.narg(topic_id)::bigint IS NULL OR i.topic_id = sqlc.narg(topic_id))
  AND (sqlc.narg(class_level_id)::bigint IS NULL OR i.class_level_id = sqlc.narg(class_level_id))
  AND (sqlc.narg(status)::text IS NULL OR i.publication_status = sqlc.narg(status))
  AND (NOT sqlc.arg(mine_only)::boolean OR i.uploaded_by_id = sqlc.arg(viewer_id))
  AND (sqlc.narg(ids)::uuid[] IS NULL OR i.id = ANY(sqlc.narg(ids)::uuid[]))
ORDER BY i.is_featured DESC, i.published_at DESC NULLS LAST, i.created_at DESC, i.id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: GetLibraryItem :one
SELECT i.id, i.title, i.description, i.content_type, i.owner_type, i.visibility_scope, i.publication_status,
       i.moderation_status, i.rejection_reason, EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id) AS has_file, i.external_url, i.duration_seconds, i.language,
       i.is_featured, i.created_at, i.updated_at, i.published_at, i.class_level_id, i.owner_institution_id,
       i.subject_id, i.topic_id, i.uploaded_by_id, u.full_name AS uploader_name,
       COALESCE(s.name, '')::text AS subject_name, COALESCE(t.name, '')::text AS topic_name,
       COALESCE(cl.name, '')::text AS class_level_name, COALESCE(i.thumbnail, '')::text AS thumbnail
FROM resources_contentitem i
JOIN accounts_user u ON u.id = i.uploaded_by_id
LEFT JOIN curriculum_subject s ON s.id = i.subject_id
LEFT JOIN curriculum_topic t ON t.id = i.topic_id
LEFT JOIN curriculum_classlevel cl ON cl.id = i.class_level_id
WHERE i.id = sqlc.arg(id) AND i.archived_at IS NULL
  -- Only PDFs open in the reader: a teacher's Word, slide or video file stays in their Resource Library.
  AND NOT EXISTS (SELECT 1 FROM library_files nf WHERE nf.item_id = i.id AND nf.content_type <> 'application/pdf')
  AND (sqlc.arg(sees_guides)::boolean OR i.content_type <> 'teacher_guide')
  AND (i.uploaded_by_id = sqlc.arg(viewer_id)
       OR i.owner_institution_id = ANY(sqlc.arg(leader_schools)::bigint[])
       OR (sqlc.arg(is_admin)::boolean AND i.visibility_scope = 'global')
       OR (i.publication_status = 'published' AND (
             i.visibility_scope = 'global'
             OR (i.visibility_scope = 'institution' AND i.owner_institution_id = ANY(sqlc.arg(member_schools)::bigint[]))
             OR (i.visibility_scope = 'class' AND EXISTS (
                   SELECT 1 FROM resources_contentvisibilityrule r
                   WHERE r.content_item_id = i.id AND r.target_class_id = ANY(sqlc.arg(class_ids)::bigint[])))
             -- Study a teacher set for this learner opens for them while it stands and that teacher still teaches them.
             OR EXISTS (SELECT 1 FROM study_recommendation_recipients sr
                        JOIN study_recommendations st ON st.id = sr.recommendation_id AND st.status = 'active'
                        JOIN classes_class sc ON sc.teacher_id = st.author_id
                        JOIN classes_classenrollment se ON se.enrolled_class_id = sc.id AND se.student_id = sr.learner_id AND se.status = 'active'
                        WHERE st.content_item_id = i.id AND sr.learner_id = sqlc.arg(viewer_id) AND sr.state <> 'removed'))));

-- name: CreateLibraryItem :one
INSERT INTO resources_contentitem (
    id, title, description, content_type, owner_type, school_level, visibility_scope, publication_status,
    moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id, vimeo_upload_status, language,
    version, is_featured, created_at, updated_at, published_at, class_level_id, owner_institution_id,
    subject_id, topic_id, uploaded_by_id)
VALUES (
    gen_random_uuid(), sqlc.arg(title), sqlc.arg(description), sqlc.arg(content_type), sqlc.arg(owner_type), '',
    sqlc.arg(visibility_scope), sqlc.arg(publication_status)::text, sqlc.arg(moderation_status), '',
    sqlc.arg(external_url), '', '', 'none', sqlc.arg(language), 1, false, now(), now(),
    CASE WHEN sqlc.arg(publication_status)::text = 'published' THEN now() END,
    sqlc.narg(class_level_id), sqlc.narg(owner_institution_id), sqlc.narg(subject_id), sqlc.narg(topic_id),
    sqlc.arg(uploaded_by_id))
RETURNING id;

-- name: UpdateLibraryItem :exec
UPDATE resources_contentitem
SET title = sqlc.arg(title), description = sqlc.arg(description), content_type = sqlc.arg(content_type),
    owner_type = sqlc.arg(owner_type), visibility_scope = sqlc.arg(visibility_scope),
    publication_status = sqlc.arg(publication_status)::text, moderation_status = sqlc.arg(moderation_status),
    rejection_reason = sqlc.arg(rejection_reason), external_url = sqlc.arg(external_url),
    language = sqlc.arg(language), class_level_id = sqlc.narg(class_level_id),
    owner_institution_id = sqlc.narg(owner_institution_id), subject_id = sqlc.narg(subject_id),
    topic_id = sqlc.narg(topic_id), version = version + 1, updated_at = now(),
    published_at = COALESCE(published_at, CASE WHEN sqlc.arg(publication_status)::text = 'published' THEN now() END)
WHERE id = sqlc.arg(id);

-- name: ArchiveLibraryItem :exec
UPDATE resources_contentitem SET archived_at = now(), publication_status = 'archived', updated_at = now()
WHERE id = $1;

-- name: LogLibraryChange :exec
INSERT INTO resources_contentauditlog (id, action, old_value, new_value, notes, timestamp, content_item_id, performed_by_id)
VALUES (gen_random_uuid(), sqlc.arg(action), sqlc.narg(old_value), sqlc.narg(new_value), sqlc.arg(notes), now(),
        sqlc.arg(content_item_id), sqlc.arg(performed_by_id));

-- ---- progress (playbook: "Continue Reading/Watching") ---------------------------

-- name: LockProgress :one
-- Where the learner was on the item, and the seconds since, for the reading the next report ends.
SELECT last_position, is_completed, GREATEST(EXTRACT(EPOCH FROM now() - COALESCE(last_accessed, now())), 0)::float8 AS seconds
FROM resources_contentengagement
WHERE student_id = sqlc.arg(student_id) AND content_item_id = sqlc.arg(item_id)
FOR UPDATE;

-- name: SaveProgress :one
-- One row per student per item. Completion never goes backwards, and an
-- item counts as finished at 95%. basis is what finishing it rests on.
INSERT INTO resources_contentengagement (
    id, view_count, active_time_seconds, completion_percentage, last_position, is_completed,
    first_accessed, last_accessed, content_item_id, student_id, completed_at, status, completion_basis)
VALUES (
    gen_random_uuid(), 1, sqlc.arg(active_seconds), sqlc.arg(completion), sqlc.arg(position),
    sqlc.arg(completion)::numeric >= 95, now(), now(), sqlc.arg(item_id), sqlc.arg(student_id),
    CASE WHEN sqlc.arg(completion)::numeric >= 95 THEN now() END,
    CASE WHEN sqlc.arg(completion)::numeric >= 95 THEN 'completed' WHEN sqlc.arg(completion)::numeric > 0 THEN 'in_progress' ELSE 'started' END,
    CASE WHEN sqlc.arg(completion)::numeric >= 95 THEN sqlc.arg(basis)::text ELSE '' END)
ON CONFLICT (student_id, content_item_id) DO UPDATE SET
    view_count = resources_contentengagement.view_count + CASE WHEN sqlc.arg(new_visit)::boolean THEN 1 ELSE 0 END,
    active_time_seconds = resources_contentengagement.active_time_seconds + EXCLUDED.active_time_seconds,
    completion_percentage = GREATEST(resources_contentengagement.completion_percentage, EXCLUDED.completion_percentage),
    last_position = EXCLUDED.last_position,
    last_accessed = now(),
    is_completed = resources_contentengagement.is_completed OR EXCLUDED.is_completed,
    completed_at = COALESCE(resources_contentengagement.completed_at, EXCLUDED.completed_at),
    status = CASE WHEN resources_contentengagement.is_completed OR EXCLUDED.is_completed THEN 'completed'
                  WHEN GREATEST(resources_contentengagement.completion_percentage, EXCLUDED.completion_percentage) > 0 THEN 'in_progress'
                  ELSE 'started' END,
    completion_basis = CASE WHEN resources_contentengagement.completion_basis = 'pages' THEN 'pages'
                            WHEN EXCLUDED.is_completed THEN EXCLUDED.completion_basis
                            ELSE resources_contentengagement.completion_basis END
RETURNING view_count, active_time_seconds, completion_percentage, last_position, is_completed, status,
          first_accessed, last_accessed, completed_at, completion_basis;

-- name: LearnerItemProgress :one
-- One learner's progress on one item; no row when they never opened it.
SELECT view_count, active_time_seconds, completion_percentage, last_position, is_completed, status,
       first_accessed, last_accessed, completed_at, completion_basis
FROM resources_contentengagement
WHERE student_id = sqlc.arg(student_id) AND content_item_id = sqlc.arg(item_id);

-- name: BookFile :one
-- The PDF an item opens, with its pages once they were counted.
SELECT storage_key, sha256, page_count FROM library_files WHERE item_id = $1 AND content_type = 'application/pdf';

-- name: SetBookPages :exec
-- The pages counted in one edition of an item's file.
UPDATE library_files SET page_count = sqlc.arg(pages)::int WHERE item_id = sqlc.arg(item_id) AND sha256 = sqlc.arg(edition);

-- name: AddPageTime :exec
INSERT INTO library_page_reads (student_id, item_id, edition, page, seconds)
VALUES (sqlc.arg(student_id), sqlc.arg(item_id), sqlc.arg(edition), sqlc.arg(page), sqlc.arg(seconds))
ON CONFLICT (student_id, item_id, edition, page) DO UPDATE SET seconds = library_page_reads.seconds + EXCLUDED.seconds;

-- name: PagesRead :one
-- The pages of one edition a learner stayed on long enough to have read.
SELECT count(*)::int FROM library_page_reads
WHERE student_id = sqlc.arg(student_id) AND item_id = sqlc.arg(item_id) AND edition = sqlc.arg(edition) AND seconds >= sqlc.arg(least)::int;

-- name: ContinueLearning :many
-- Items the student started, hasn't finished and can still see, most recent first.
SELECT e.content_item_id, e.completion_percentage, e.last_position, e.last_accessed,
       i.title, i.content_type, i.external_url, EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id) AS has_file, i.duration_seconds
FROM resources_contentengagement e
JOIN resources_contentitem i ON i.id = e.content_item_id
WHERE e.student_id = sqlc.arg(student_id) AND NOT e.is_completed AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
  AND (i.uploaded_by_id = sqlc.arg(student_id)
       OR (i.publication_status = 'published' AND (
             i.visibility_scope = 'global'
             OR (i.visibility_scope = 'institution' AND i.owner_institution_id = ANY(sqlc.arg(member_schools)::bigint[]))
             OR (i.visibility_scope = 'class' AND EXISTS (
                   SELECT 1 FROM resources_contentvisibilityrule r
                   WHERE r.content_item_id = i.id AND r.target_class_id = ANY(sqlc.arg(class_ids)::bigint[])))
             -- A teacher's own book opens for the learner they set it for, on the terms it opens under (GetLibraryItem).
             OR EXISTS (SELECT 1 FROM study_recommendation_recipients sr
                        JOIN study_recommendations st ON st.id = sr.recommendation_id AND st.status = 'active'
                        JOIN classes_class sc ON sc.teacher_id = st.author_id
                        JOIN classes_classenrollment se ON se.enrolled_class_id = sc.id AND se.student_id = sr.learner_id AND se.status = 'active'
                        WHERE st.content_item_id = i.id AND sr.learner_id = sqlc.arg(student_id) AND sr.state <> 'removed'))))
ORDER BY e.last_accessed DESC NULLS LAST
LIMIT 20;

-- ---- class reading lists (playbook: "teacher-curated class reading lists",
-- "assign required readings with target completion dates") -----------------

-- name: LibraryClassOwner :one
SELECT institution_id, teacher_id FROM classes_class WHERE id = $1;

-- name: ShareItemWithClass :exec
INSERT INTO resources_contentvisibilityrule (created_at, content_item_id, target_class_id)
SELECT now(), sqlc.arg(item_id), sqlc.arg(class_id)
WHERE NOT EXISTS (SELECT 1 FROM resources_contentvisibilityrule
                  WHERE content_item_id = sqlc.arg(item_id) AND target_class_id = sqlc.arg(class_id));

-- name: AssignItemToClass :execrows
-- One assignment per actively enrolled student; sharing again updates the
-- due date and reactivates it.
INSERT INTO resources_contentassignment (
    id, assigned_by_type, assignment_type, priority, note, due_date, is_active, created_at, updated_at,
    assigned_by_id, content_item_id, student_id, target_class_id)
SELECT gen_random_uuid(), 'teacher', sqlc.arg(assignment_type), 'medium', sqlc.arg(note), sqlc.narg(due_date),
       true, now(), now(), sqlc.arg(assigned_by), sqlc.arg(item_id), e.student_id, sqlc.arg(class_id)
FROM classes_classenrollment e
WHERE e.enrolled_class_id = sqlc.arg(class_id) AND e.status = 'active'
ON CONFLICT (content_item_id, student_id, assigned_by_type) DO UPDATE SET
    assignment_type = EXCLUDED.assignment_type, note = EXCLUDED.note, due_date = EXCLUDED.due_date,
    is_active = true, target_class_id = EXCLUDED.target_class_id, updated_at = now();

-- name: PromoteItemToClass :exec
-- A teacher's private item becomes visible to the classes it is shared with.
UPDATE resources_contentitem SET visibility_scope = 'class', updated_at = now()
WHERE id = $1 AND visibility_scope = 'private';

-- name: UnshareItemFromClass :exec
DELETE FROM resources_contentvisibilityrule WHERE content_item_id = sqlc.arg(item_id) AND target_class_id = sqlc.arg(class_id);

-- name: DeactivateClassAssignments :exec
UPDATE resources_contentassignment SET is_active = false, updated_at = now()
WHERE content_item_id = sqlc.arg(item_id) AND target_class_id = sqlc.arg(class_id);

-- name: ClassReadingList :many
-- Items shared with a class, with how many of its students have finished.
SELECT i.id, i.title, i.content_type, i.external_url, EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id) AS has_file,
       min(a.due_date)::timestamptz AS due_date, COALESCE(bool_or(a.assignment_type = 'required'), false)::boolean AS required,
       count(DISTINCT a.student_id) AS assigned,
       count(DISTINCT e.student_id) FILTER (WHERE e.is_completed) AS completed,
       count(DISTINCT e.student_id) FILTER (WHERE e.is_completed AND e.completion_basis = 'said') AS said
FROM resources_contentvisibilityrule r
JOIN resources_contentitem i ON i.id = r.content_item_id AND i.archived_at IS NULL
LEFT JOIN resources_contentassignment a ON a.content_item_id = i.id AND a.target_class_id = r.target_class_id AND a.is_active
LEFT JOIN resources_contentengagement e ON e.content_item_id = i.id AND e.student_id = a.student_id
WHERE r.target_class_id = $1
GROUP BY i.id, i.title, i.content_type, i.external_url
ORDER BY min(a.due_date) NULLS LAST, i.title;

-- name: AssignedReading :many
-- Active reading assigned to these learners, with each one's progress.
SELECT a.id, a.student_id, a.note, a.due_date, a.target_class_id,
       -- Reading set as study is as required as the teacher made that study.
       (a.assignment_type = 'required' OR EXISTS (
           SELECT 1 FROM study_recommendation_recipients sr JOIN study_recommendations st ON st.id = sr.recommendation_id
           WHERE sr.learner_id = a.student_id AND st.content_item_id = a.content_item_id AND st.status = 'active' AND st.required
             AND sr.state <> 'removed'))::boolean AS required,
       i.id AS item_id, i.title, i.content_type, i.external_url, EXISTS (SELECT 1 FROM library_files lf WHERE lf.item_id = i.id) AS has_file,
       COALESCE(e.completion_percentage, 0)::numeric AS completion, COALESCE(e.is_completed, false)::boolean AS is_completed
FROM resources_contentassignment a
JOIN resources_contentitem i ON i.id = a.content_item_id AND i.archived_at IS NULL AND i.content_type <> 'teacher_guide'
LEFT JOIN resources_contentengagement e ON e.content_item_id = i.id AND e.student_id = a.student_id
WHERE a.is_active AND a.student_id = ANY(sqlc.arg(learner_ids)::bigint[])
ORDER BY COALESCE(e.is_completed, false), a.due_date NULLS LAST, i.title;

-- ---- files Maple holds ------------------------------------------------------------

-- name: SaveLibraryFile :exec
-- An item's file, replacing the one it had.
INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, page_count)
VALUES (sqlc.arg(item_id), sqlc.arg(content_type), sqlc.arg(size_bytes), sqlc.arg(sha256), sqlc.arg(storage_key), sqlc.arg(uploaded_by), sqlc.arg(page_count)::int)
ON CONFLICT (item_id) DO UPDATE SET content_type = EXCLUDED.content_type, size_bytes = EXCLUDED.size_bytes,
    sha256 = EXCLUDED.sha256, storage_key = EXCLUDED.storage_key, uploaded_by = EXCLUDED.uploaded_by, created_at = now(),
    page_count = EXCLUDED.page_count;

-- name: LibraryFile :one
-- The file of an item that is still in the library.
SELECT f.content_type, f.size_bytes, f.sha256, f.storage_key
FROM library_files f JOIN resources_contentitem i ON i.id = f.item_id AND i.archived_at IS NULL
WHERE f.item_id = $1;

-- name: LibraryFileVersion :one
-- An earlier version of an item's file, kept for work that still opens it.
SELECT f.content_type, f.size_bytes, f.sha256, f.storage_key
FROM library_file_versions f JOIN resources_contentitem i ON i.id = f.item_id AND i.archived_at IS NULL
WHERE f.item_id = $1 AND f.version = $2;

-- ---- a reader's notes and bookmarks ----------------------------------------------

-- name: LibraryNotes :many
-- One person's notes in one book, by page then when they were written.
SELECT id, page, body, created_at, updated_at FROM library_notes
WHERE user_id = sqlc.arg(user_id) AND item_id = sqlc.arg(item_id)
ORDER BY page, created_at
LIMIT sqlc.arg(max_rows);

-- name: AddLibraryNote :one
-- A new note, unless the person already has the most a book may hold.
INSERT INTO library_notes (item_id, user_id, page, body)
SELECT sqlc.arg(item_id)::uuid, sqlc.arg(user_id)::bigint, sqlc.arg(page)::int, sqlc.arg(body)::text
WHERE (SELECT count(*) FROM library_notes n WHERE n.user_id = sqlc.arg(user_id)::bigint AND n.item_id = sqlc.arg(item_id)::uuid) < sqlc.arg(max_notes)::bigint
RETURNING id, page, body, created_at, updated_at;

-- name: EditLibraryNote :one
-- A person's own note with new words, in a book still in the library; none when it no longer says what they opened.
UPDATE library_notes n SET body = sqlc.arg(body), updated_at = now()
FROM resources_contentitem i
WHERE n.id = sqlc.arg(id) AND n.user_id = sqlc.arg(user_id) AND i.id = n.item_id AND i.archived_at IS NULL
  AND (sqlc.narg(was)::text IS NULL OR n.body = sqlc.narg(was)::text)
RETURNING n.id, n.page, n.body, n.created_at, n.updated_at;

-- name: LibraryNoteBody :one
-- What a person's own note says now, in a book still in the library.
SELECT n.body FROM library_notes n JOIN resources_contentitem i ON i.id = n.item_id
WHERE n.id = sqlc.arg(id) AND n.user_id = sqlc.arg(user_id) AND i.archived_at IS NULL;

-- name: DeleteLibraryNote :execrows
DELETE FROM library_notes WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id);

-- name: LibraryBookmarks :many
SELECT page, created_at FROM library_bookmarks
WHERE user_id = sqlc.arg(user_id) AND item_id = sqlc.arg(item_id)
ORDER BY page
LIMIT sqlc.arg(max_rows);

-- name: AddLibraryBookmark :one
-- A bookmarked page; bookmarking it again keeps the first.
INSERT INTO library_bookmarks (item_id, user_id, page) VALUES (sqlc.arg(item_id), sqlc.arg(user_id), sqlc.arg(page))
ON CONFLICT (user_id, item_id, page) DO UPDATE SET page = EXCLUDED.page
RETURNING page, created_at;

-- name: DeleteLibraryBookmark :exec
DELETE FROM library_bookmarks WHERE user_id = sqlc.arg(user_id) AND item_id = sqlc.arg(item_id) AND page = sqlc.arg(page);

-- name: LibraryHighlights :many
-- One person's highlights in one book, by page then when they were made.
SELECT id, page, quote, color, rects, created_at FROM library_highlights
WHERE user_id = sqlc.arg(user_id) AND item_id = sqlc.arg(item_id)
ORDER BY page, created_at
LIMIT sqlc.arg(max_rows);

-- name: AddLibraryHighlight :one
-- A new highlight, unless the person already has the most a book may hold.
INSERT INTO library_highlights (item_id, user_id, page, quote, color, rects)
SELECT sqlc.arg(item_id)::uuid, sqlc.arg(user_id)::bigint, sqlc.arg(page)::int, sqlc.arg(quote)::text, sqlc.arg(color)::text, sqlc.arg(rects)::jsonb
WHERE (SELECT count(*) FROM library_highlights h WHERE h.user_id = sqlc.arg(user_id)::bigint AND h.item_id = sqlc.arg(item_id)::uuid) < sqlc.arg(max_highlights)::bigint
RETURNING id, page, quote, color, rects, created_at;

-- name: DeleteLibraryHighlight :execrows
DELETE FROM library_highlights WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id);

-- name: CurriculumRelatedItems :many
-- Other catalogue items that share an outcome or a topic with an item (docs/curriculum-cbc.md phase 4): where each
-- sits is its curriculum review mappings or, for an item no reviewer has mapped, the catalogue's one topic. Most
-- shared outcomes first, then most shared topics; misclassified and archived items are left out. Who may see them
-- is the caller's to decide.
WITH mine AS (
    SELECT m.topic_id, mc.competency_id
    FROM resource_curriculum_mappings m
    LEFT JOIN resource_mapping_competencies mc ON mc.mapping_id = m.id
    WHERE m.content_item_id = sqlc.arg(item_id)::uuid AND m.topic_id IS NOT NULL
    UNION
    SELECT i.topic_id, NULL::bigint
    FROM resources_contentitem i
    WHERE i.id = sqlc.arg(item_id)::uuid AND i.topic_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM resource_curriculum_mappings m WHERE m.content_item_id = i.id)
), theirs AS (
    SELECT m.content_item_id AS item_id, m.topic_id, mc.competency_id
    FROM resource_curriculum_mappings m
    LEFT JOIN resource_mapping_competencies mc ON mc.mapping_id = m.id
    WHERE m.content_item_id IS NOT NULL AND m.content_item_id <> sqlc.arg(item_id)::uuid
      AND (m.topic_id IN (SELECT topic_id FROM mine) OR mc.competency_id IN (SELECT competency_id FROM mine))
    UNION ALL
    SELECT i.id, i.topic_id, NULL::bigint
    FROM resources_contentitem i
    WHERE i.id <> sqlc.arg(item_id)::uuid AND i.topic_id IN (SELECT topic_id FROM mine)
      AND NOT EXISTS (SELECT 1 FROM resource_curriculum_mappings m WHERE m.content_item_id = i.id)
)
SELECT t.item_id::text AS item_id,
       count(DISTINCT t.competency_id) FILTER (WHERE t.competency_id IN (SELECT competency_id FROM mine))::bigint AS outcomes,
       count(DISTINCT t.topic_id) FILTER (WHERE t.topic_id IN (SELECT topic_id FROM mine))::bigint AS topics
FROM theirs t
LEFT JOIN resource_alignments a ON a.content_item_id = t.item_id
WHERE COALESCE(a.status, 'unverified') NOT IN ('misclassified', 'archived')
GROUP BY t.item_id
ORDER BY outcomes DESC, topics DESC, t.item_id
LIMIT sqlc.arg(page_limit);
