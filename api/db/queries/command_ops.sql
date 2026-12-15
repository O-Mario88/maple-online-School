-- name: OpsSamples :many
-- Every reading of the charts between two moments, oldest first.
SELECT metric, at, value
FROM command_ops_samples
WHERE at >= @since AND at < @until
ORDER BY metric, at;

-- name: OpsLatestSample :one
-- When the monitoring last read a chart.
SELECT COALESCE(max(at), 'epoch'::timestamptz)::timestamptz AS at FROM command_ops_samples;

-- name: OpsReadings :many
SELECT measure, value, read_at FROM command_ops_readings ORDER BY measure;

-- name: OpsQueries :many
SELECT query, avg_ms FROM command_ops_queries ORDER BY position;

-- name: OpsQueues :many
SELECT name, jobs FROM command_ops_queues ORDER BY position, name;

-- name: OpsRooms :many
SELECT room, title, teacher, students, region, rtt_ms, loss FROM command_ops_rooms ORDER BY position, room;

-- name: OpsIncidents :many
SELECT id, ref, severity, title, service, started_at, status FROM command_ops_incidents ORDER BY position, id;

-- name: OpsIncidentSteps :many
-- Every step an admin moved an incident on, newest first within each incident.
SELECT incident_id, from_status, to_status, by_name, at
FROM command_ops_incident_steps
ORDER BY incident_id, id DESC;

-- name: LockOpsIncident :one
SELECT id, ref, status FROM command_ops_incidents WHERE ref = @ref FOR UPDATE;

-- name: SetOpsIncidentStatus :exec
UPDATE command_ops_incidents SET status = @status WHERE id = @id;

-- name: AddOpsIncidentStep :exec
INSERT INTO command_ops_incident_steps (incident_id, from_status, to_status, by_user, by_name)
VALUES (@incident_id, @from_status, @to_status, @by_user, @by_name);

-- name: LockOpsReading :one
SELECT value FROM command_ops_readings WHERE measure = @measure FOR UPDATE;

-- name: SetOpsReading :exec
UPDATE command_ops_readings SET value = @value, read_at = now() WHERE measure = @measure;

-- name: OpsPlaybook :many
SELECT title, body FROM command_ops_playbook ORDER BY position;
