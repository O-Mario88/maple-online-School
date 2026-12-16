-- name: OfflineDevices :many
-- A person's devices still in use, oldest first.
SELECT id, name, platform, created_at, last_seen_at FROM offline_devices
WHERE user_id = sqlc.arg(user_id) AND removed_at IS NULL
ORDER BY created_at;

-- name: OfflineDeviceByKey :one
SELECT id, name, platform, created_at, last_seen_at FROM offline_devices
WHERE user_id = sqlc.arg(user_id) AND public_key = sqlc.arg(public_key) AND removed_at IS NULL;

-- name: AddOfflineDevice :one
-- A new device, unless the person already has the most they may.
INSERT INTO offline_devices (user_id, name, platform, public_key)
SELECT sqlc.arg(user_id)::bigint, sqlc.arg(name)::text, sqlc.arg(platform)::text, sqlc.arg(public_key)::text
WHERE (SELECT count(*) FROM offline_devices d WHERE d.user_id = sqlc.arg(user_id)::bigint AND d.removed_at IS NULL) < sqlc.arg(max_devices)::bigint
RETURNING id, name, platform, created_at, last_seen_at;

-- name: TouchOfflineDevice :one
-- One of a person's devices still in use, seen now.
UPDATE offline_devices SET last_seen_at = now()
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND removed_at IS NULL
RETURNING id, name, platform, created_at, last_seen_at;

-- name: RemoveOfflineDevice :execrows
UPDATE offline_devices SET removed_at = now()
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND removed_at IS NULL;

-- name: RevokeDeviceLicenses :many
-- Every licence still held on a device, revoked for a reason.
UPDATE offline_licenses SET revoked_at = now(), revoked_reason = sqlc.arg(reason)
WHERE device_id = sqlc.arg(device_id) AND revoked_at IS NULL
RETURNING id;

-- name: OfflineLicenses :many
-- The licences held on one of a person's devices, by book title.
SELECT l.id, l.item_id, i.title, l.package_sha, l.issued_at, l.renewed_at, l.expires_at
FROM offline_licenses l JOIN resources_contentitem i ON i.id = l.item_id
WHERE l.device_id = sqlc.arg(device_id) AND l.user_id = sqlc.arg(user_id) AND l.revoked_at IS NULL
ORDER BY i.title, l.id;

-- name: HeldOfflineLicense :one
-- The licence held for a book on a device, if any.
SELECT l.id, l.item_id, i.title, l.package_sha, l.issued_at, l.renewed_at, l.expires_at
FROM offline_licenses l JOIN resources_contentitem i ON i.id = l.item_id
WHERE l.device_id = sqlc.arg(device_id) AND l.item_id = sqlc.arg(item_id) AND l.revoked_at IS NULL;

-- name: OfflineLicense :one
-- One of a person's licences still held, with its device.
SELECT l.id, l.device_id, l.item_id, i.title, l.package_sha, l.issued_at, l.renewed_at, l.expires_at
FROM offline_licenses l JOIN resources_contentitem i ON i.id = l.item_id
WHERE l.id = sqlc.arg(id) AND l.user_id = sqlc.arg(user_id) AND l.revoked_at IS NULL;

-- name: IssueOfflineLicense :one
-- A new licence for a book on a device; none when one is already held there.
INSERT INTO offline_licenses (user_id, device_id, item_id, package_sha, issued_at, expires_at)
VALUES (sqlc.arg(user_id), sqlc.arg(device_id), sqlc.arg(item_id), sqlc.arg(package_sha), sqlc.arg(issued_at), sqlc.arg(expires_at))
ON CONFLICT (device_id, item_id) WHERE revoked_at IS NULL DO NOTHING
RETURNING id;

-- name: RenewOfflineLicense :execrows
UPDATE offline_licenses SET renewed_at = sqlc.arg(renewed_at), expires_at = sqlc.arg(expires_at), package_sha = sqlc.arg(package_sha)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND revoked_at IS NULL;

-- name: RevokeOfflineLicense :execrows
UPDATE offline_licenses SET revoked_at = now(), revoked_reason = sqlc.arg(reason)
WHERE id = sqlc.arg(id) AND user_id = sqlc.arg(user_id) AND revoked_at IS NULL;

-- name: AddOfflineLicenseEvent :exec
INSERT INTO offline_license_events (license_id, kind, expires_at) VALUES (sqlc.arg(license_id), sqlc.arg(kind), sqlc.narg(expires_at));
