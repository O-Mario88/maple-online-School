-- +goose Up
-- Maple Secure Offline Learning, step 1 (docs/offline-learning.md): the devices a Premium learner saves
-- books on, and the licences that let a saved book open offline. A licence lasts at most 168 hours and never
-- past the learner's Premium; it is renewed only when the learner asks. Every issue, renewal and revocation is
-- written to offline_license_events, the record of who held what and when.
CREATE TABLE offline_devices (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    name         text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80 AND name = btrim(name)),
    platform     text        NOT NULL CHECK (platform IN ('ios', 'android')),
    -- The device's public key (32 bytes, base64): a saved book's key is wrapped to it, so only that
    -- install can open the copy.
    public_key   text        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    removed_at   timestamptz
);
CREATE UNIQUE INDEX offline_devices_key ON offline_devices (user_id, public_key) WHERE removed_at IS NULL;
CREATE INDEX offline_devices_person ON offline_devices (user_id) WHERE removed_at IS NULL;

CREATE TABLE offline_licenses (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        bigint      NOT NULL REFERENCES accounts_user(id) ON DELETE CASCADE,
    device_id      uuid        NOT NULL REFERENCES offline_devices(id) ON DELETE CASCADE,
    item_id        uuid        NOT NULL REFERENCES resources_contentitem(id) ON DELETE CASCADE,
    -- The version of the book saved: its file's SHA-256. A renewal that finds another version says so.
    package_sha    text        NOT NULL CHECK (package_sha ~ '^[0-9a-f]{64}$'),
    issued_at      timestamptz NOT NULL,
    renewed_at     timestamptz,
    expires_at     timestamptz NOT NULL,
    revoked_at     timestamptz,
    revoked_reason text        CHECK (revoked_reason IN ('removed', 'device_removed', 'unavailable')),
    CONSTRAINT offline_licenses_seven_days CHECK (expires_at <= coalesce(renewed_at, issued_at) + interval '168 hours')
);
CREATE UNIQUE INDEX offline_licenses_one ON offline_licenses (device_id, item_id) WHERE revoked_at IS NULL;

CREATE TABLE offline_license_events (
    id         bigserial   PRIMARY KEY,
    license_id uuid        NOT NULL REFERENCES offline_licenses(id) ON DELETE CASCADE,
    kind       text        NOT NULL CHECK (kind IN ('issued', 'renewed', 'revoked')),
    at         timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz
);
CREATE INDEX offline_license_events_license ON offline_license_events (license_id, at);

-- +goose Down
DROP TABLE offline_license_events;
DROP TABLE offline_licenses;
DROP TABLE offline_devices;
