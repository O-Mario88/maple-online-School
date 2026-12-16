-- name: CommsThreads :many
-- Every conversation, the latest first, with whether the admin asking has muted it.
SELECT t.id, t.ref, t.name, t.kind, t.sub, t.icon, t.tone, t.photo_key, t.verified, t.created_at, t.created_by,
       t.archived, t.unread, t.mentions, t.preview, t.last_at,
       EXISTS (SELECT 1 FROM command_comms_mutes m WHERE m.thread_id = t.id AND m.user_id = @user_id) AS muted
FROM command_comms_threads t
ORDER BY t.last_at DESC, t.id DESC;

-- name: CommsParticipants :many
SELECT thread_id, name, role, photo_key, online FROM command_comms_participants ORDER BY thread_id, position;

-- name: CommsMessages :many
SELECT id, thread_id, at, by_name, body, mentions, file_name, file_size
FROM command_comms_messages ORDER BY thread_id, at, id;

-- name: CommsReactions :many
SELECT message_id, emoji, who FROM command_comms_reactions ORDER BY seq;

-- name: CommsFiles :many
SELECT thread_id, name, size, kind, shared_on FROM command_comms_files ORDER BY thread_id, position;

-- name: CommsLinks :many
SELECT thread_id, url FROM command_comms_links ORDER BY thread_id, position;

-- name: CommsTasks :many
SELECT thread_id, body, by_name, at FROM command_comms_tasks ORDER BY thread_id, at DESC, id DESC;

-- name: CommsMeetings :many
SELECT thread_id, starts_at, minutes, by_name, at FROM command_comms_meetings ORDER BY thread_id, at DESC, id DESC;

-- name: CommsLatest :one
-- When a conversation last moved: the inbox reads "today" and "yesterday" from it.
SELECT COALESCE(max(last_at), 'epoch'::timestamptz)::timestamptz AS at FROM command_comms_threads;

-- name: CommsPeriod :one
-- Messages written between two moments, and the conversations in the inbox that moved between them.
SELECT (SELECT count(*) FROM command_comms_messages WHERE at >= @since AND at < @until)::bigint AS messages,
       (SELECT count(*) FROM command_comms_threads WHERE NOT archived AND last_at >= @since AND last_at < @until)::bigint AS conversations;

-- name: CommsInbox :one
-- The inbox's counts: conversations in it, those with unread messages, those mentioning it, and its announcement
-- and broadcast conversations.
SELECT count(*)::bigint AS all_threads,
       count(*) FILTER (WHERE unread > 0)::bigint AS unread,
       count(*) FILTER (WHERE mentions > 0)::bigint AS mentions,
       count(*) FILTER (WHERE kind = 'System Broadcast')::bigint AS announcements,
       count(*) FILTER (WHERE kind = 'Broadcast')::bigint AS broadcasts
FROM command_comms_threads WHERE NOT archived;

-- name: CommsThreadForUpdate :one
SELECT id, ref, name, archived FROM command_comms_threads WHERE ref = $1 FOR UPDATE;

-- name: AddCommsMessage :one
INSERT INTO command_comms_messages (thread_id, at, by_name, body, mentions)
VALUES (@thread_id, @at, @by_name, @body, @mentions::text[])
RETURNING id;

-- name: TouchCommsThread :exec
-- A message was written: it becomes the preview and the conversation counts as read.
UPDATE command_comms_threads SET preview = @preview, last_at = @last_at, unread = 0, mentions = 0 WHERE id = @id;

-- name: ReadCommsThread :exec
UPDATE command_comms_threads SET unread = 0, mentions = 0 WHERE id = $1;

-- name: ArchiveCommsThread :exec
UPDATE command_comms_threads SET archived = @archived WHERE id = @id;

-- name: MuteCommsThread :exec
INSERT INTO command_comms_mutes (thread_id, user_id) VALUES (@thread_id, @user_id) ON CONFLICT DO NOTHING;

-- name: UnmuteCommsThread :exec
DELETE FROM command_comms_mutes WHERE thread_id = @thread_id AND user_id = @user_id;

-- name: CommsMessageInThread :one
SELECT EXISTS (SELECT 1 FROM command_comms_messages WHERE id = @id AND thread_id = @thread_id) AS found;

-- name: TakeBackCommsReaction :execrows
DELETE FROM command_comms_reactions WHERE message_id = @message_id AND emoji = @emoji AND who = @who;

-- name: AddCommsReaction :exec
INSERT INTO command_comms_reactions (message_id, emoji, who) VALUES (@message_id, @emoji, @who) ON CONFLICT DO NOTHING;

-- name: StartCommsThread :one
-- A new internal conversation, named "c" and its number.
WITH n AS (SELECT nextval(pg_get_serial_sequence('command_comms_threads', 'id')) AS id)
INSERT INTO command_comms_threads (id, ref, name, kind, sub, icon, tone, created_at, created_by, last_at)
SELECT n.id, 'c' || n.id, @name, 'Internal', 'Internal · 1 member', 'people', 'blue', @at, @created_by, @at FROM n
RETURNING id, ref;

-- name: AddCommsTask :exec
INSERT INTO command_comms_tasks (thread_id, body, by_name, at) VALUES (@thread_id, @body, @by_name, @at);

-- name: AddCommsMeeting :exec
INSERT INTO command_comms_meetings (thread_id, starts_at, minutes, by_name, at) VALUES (@thread_id, @starts_at, @minutes, @by_name, @at);
