-- +goose Up
-- Maple Command › Users & Growth › Regions (Edwin's references of 21 Dec 2026): what the page is worked out from that
-- Maple didn't keep.

-- How each cell of Maple's servers did in a minute. The API writes its own cell's row, one a minute even when nobody
-- asked for anything, so a cell with no late row is out of reach.
CREATE TABLE cell_readings (
    cell     text        NOT NULL CHECK (cell ~ '^[a-z]{2}$'),
    at       timestamptz NOT NULL,
    requests integer     NOT NULL CHECK (requests >= 0),
    total_ms bigint      NOT NULL CHECK (total_ms >= 0),
    failed   integer     NOT NULL CHECK (failed >= 0 AND failed <= requests),
    PRIMARY KEY (cell, at)
);

-- Where Maple is open and what each country's launch rests on. Whether its payments work and its cell answers is
-- read when it is asked, not kept here.
CREATE TABLE country_launches (
    country       text        PRIMARY KEY CHECK (country ~ '^[A-Z]{2}$'),
    stage         text        NOT NULL CHECK (stage IN ('live', 'pilot', 'waitlist')),
    curriculum    text        NOT NULL CHECK (length(curriculum) BETWEEN 1 AND 40),
    -- The country's examining body whose papers and grades Maple has set up; '' while there is none.
    board         text        NOT NULL DEFAULT '' CHECK (length(board) <= 20),
    -- Names in maple_integrations a payment there can go through.
    rails         text[]      NOT NULL DEFAULT '{}',
    -- Whether Maple is resident there for tax; null until an adviser has said.
    tax_residency text        CHECK (tax_residency IN ('local', 'non_local')),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
-- Sign-up is open in the two countries whose curricula are published; schools in the other four may ask for theirs while
-- they set up. Tax residency is settled only at home.
INSERT INTO country_launches (country, stage, curriculum, board, rails, tax_residency) VALUES
    ('UG', 'live', 'UCE/UNEB', 'UNEB', '{MTN MoMo,Airtel Money}', 'local'),
    ('KE', 'live', 'CBE', 'KNEC', '{M-Pesa}', NULL),
    ('TZ', 'waitlist', 'NECTA', '', '{}', NULL),
    ('RW', 'waitlist', 'REB', '', '{}', NULL),
    ('NG', 'waitlist', 'WAEC', '', '{}', NULL),
    ('GH', 'waitlist', 'WAEC', '', '{}', NULL);

-- Who is waiting for a curriculum Maple hasn't opened. Nobody's name is needed to count them; an account is kept so
-- the same person isn't counted twice.
CREATE TABLE launch_waitlist (
    id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    country    text        NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
    curriculum text        NOT NULL CHECK (length(curriculum) BETWEEN 1 AND 40),
    account_id bigint      REFERENCES accounts_user (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, curriculum)
);
CREATE INDEX launch_waitlist_country ON launch_waitlist (country, curriculum);

-- Maple's figures are in shillings of Uganda; a country's own currency is shown beside them once it has a rate.
ALTER TABLE maple_fx_rates DROP CONSTRAINT maple_fx_rates_currency_check;
ALTER TABLE maple_fx_rates ADD CONSTRAINT maple_fx_rates_currency_check CHECK (currency IN ('KES', 'USD', 'TZS', 'RWF', 'NGN', 'GHS', 'ZAR', 'GBP'));

-- +goose Down
DELETE FROM maple_fx_rates WHERE currency NOT IN ('KES', 'USD');
ALTER TABLE maple_fx_rates DROP CONSTRAINT maple_fx_rates_currency_check;
ALTER TABLE maple_fx_rates ADD CONSTRAINT maple_fx_rates_currency_check CHECK (currency IN ('KES', 'USD'));
DROP TABLE launch_waitlist;
DROP TABLE country_launches;
DROP TABLE cell_readings;
