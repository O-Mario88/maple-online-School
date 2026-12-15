-- +goose Up
-- Maple Command › Security › Support & Escalations: what a ticket keeps beyond its row (the device and address it
-- came from, the messages in its conversation and how many came before the records, and its internal notes, each
-- with who wrote it), the support team tickets are handed to (one of them takes L2 escalations), and the daily
-- volume from before the records, brought forward for the chart.

ALTER TABLE command_support_tickets
    ADD COLUMN device           text    NOT NULL DEFAULT '' CHECK (length(device) <= 200),
    ADD COLUMN ip               text    NOT NULL DEFAULT '' CHECK (length(ip) <= 64),
    ADD COLUMN ip_place         text    NOT NULL DEFAULT '' CHECK (length(ip_place) <= 120),
    ADD COLUMN earlier_messages integer NOT NULL DEFAULT 0 CHECK (earlier_messages >= 0);

CREATE TABLE command_support_messages (
    ticket_id bigint      NOT NULL REFERENCES command_support_tickets (id) ON DELETE CASCADE,
    position  integer     NOT NULL,
    at        timestamptz NOT NULL,
    author    text        NOT NULL CHECK (length(author) BETWEEN 1 AND 120),
    body      text        NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
    PRIMARY KEY (ticket_id, position)
);

CREATE TABLE command_support_notes (
    id        bigserial   PRIMARY KEY,
    ticket_id bigint      NOT NULL REFERENCES command_support_tickets (id) ON DELETE CASCADE,
    at        timestamptz NOT NULL,
    body      text        NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
    by_name   text        NOT NULL DEFAULT '' CHECK (length(by_name) <= 120)
);
CREATE INDEX command_support_notes_ticket ON command_support_notes (ticket_id, at DESC, id DESC);

CREATE TABLE command_support_team (
    position  integer PRIMARY KEY,
    name      text    NOT NULL UNIQUE CHECK (length(name) BETWEEN 1 AND 120),
    photo_key text    NOT NULL DEFAULT '',
    l2_lead   boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX command_support_team_one_lead ON command_support_team (l2_lead) WHERE l2_lead;

CREATE TABLE command_support_days (
    day       date    PRIMARY KEY,
    created   integer NOT NULL CHECK (created >= 0),
    resolved  integer NOT NULL CHECK (resolved >= 0),
    escalated integer NOT NULL CHECK (escalated >= 0)
);

-- +goose Down
DROP TABLE command_support_days;
DROP TABLE command_support_team;
DROP TABLE command_support_notes;
DROP TABLE command_support_messages;
ALTER TABLE command_support_tickets DROP COLUMN earlier_messages, DROP COLUMN ip_place, DROP COLUMN ip, DROP COLUMN device;
