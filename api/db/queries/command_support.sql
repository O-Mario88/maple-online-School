-- Maple Command › Security › Support & Escalations.

-- name: SupportTickets :many
-- The tickets raised in a range, newest first.
SELECT id, ref, position, subject, category, requester, email, photo_key, tenant, priority, status, created_at, sla_hours,
       assignee, assignee_photo, level, description, room, device, ip, ip_place, earlier_messages
FROM command_support_tickets
WHERE created_at >= sqlc.arg(since) AND created_at < sqlc.arg(until)
ORDER BY created_at DESC, position
LIMIT 2000;

-- name: SupportNotes :many
SELECT ticket_id, at, body, by_name FROM command_support_notes WHERE ticket_id = ANY(sqlc.arg(ids)::bigint[]) ORDER BY ticket_id, at DESC, id DESC;

-- name: SupportMessages :many
SELECT ticket_id, at, author, body FROM command_support_messages WHERE ticket_id = ANY(sqlc.arg(ids)::bigint[]) ORDER BY ticket_id, position;

-- name: SupportTeam :many
SELECT name, photo_key, l2_lead FROM command_support_team ORDER BY position;

-- name: SupportDays :many
-- The daily volume from before the records, for the days in a range.
SELECT day, created, resolved, escalated FROM command_support_days WHERE day >= sqlc.arg(since)::date AND day < sqlc.arg(until)::date ORDER BY day;

-- name: SupportLatest :one
-- The desk's latest recorded moment: a ticket raised or a note written.
SELECT GREATEST((SELECT max(created_at) FROM command_support_tickets), (SELECT max(at) FROM command_support_notes))::timestamptz AS at;

-- name: SupportTicketForUpdate :one
SELECT id, ref, status, assignee, level, requester FROM command_support_tickets WHERE ref = $1 FOR UPDATE;

-- name: SetSupportTicket :exec
UPDATE command_support_tickets SET status = sqlc.arg(status), assignee = sqlc.arg(assignee), assignee_photo = sqlc.arg(assignee_photo),
    level = sqlc.arg(level)
WHERE id = sqlc.arg(id);

-- name: AddSupportNote :exec
INSERT INTO command_support_notes (ticket_id, at, body, by_name) VALUES ($1, $2, $3, $4);
