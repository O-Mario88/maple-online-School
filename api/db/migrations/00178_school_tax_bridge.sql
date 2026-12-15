-- +goose Up
-- A taxable school's book-to-tax bridge (Edwin's school payroll spec, section 4, Tier 2; phase 29f). The Bursar
-- marks each expense account tax doesn't allow (depreciation, proprietor drawings and personal expenses, penalties)
-- as an add-back, and records each year's wear and tear pools; the class rates are dated rows.
ALTER TABLE fin_accounts ADD COLUMN tax_treatment text NOT NULL DEFAULT 'ALLOWED' CHECK (tax_treatment IN ('ALLOWED', 'ADD_BACK'));

CREATE TABLE capital_allowance_classes (
    class          integer NOT NULL CHECK (class BETWEEN 1 AND 9),
    effective_from date    NOT NULL,
    rate_bp        integer NOT NULL CHECK (rate_bp BETWEEN 0 AND 10000),
    description    text    NOT NULL,
    source         text    NOT NULL,
    PRIMARY KEY (class, effective_from)
);
-- Edwin's classes (12 Dec 2026), to be checked against the Income Tax Act's Sixth Schedule before they are relied on.
INSERT INTO capital_allowance_classes (class, effective_from, rate_bp, description, source) VALUES
    (1, '2000-07-01', 4000, 'Computers and ICT equipment', 'Edwin 12 Dec 2026; ITA Sixth Schedule'),
    (2, '2000-07-01', 3000, 'Laboratory and kitchen equipment', 'Edwin 12 Dec 2026; ITA Sixth Schedule'),
    (3, '2000-07-01', 2000, 'Buses, furniture and fittings', 'Edwin 12 Dec 2026; ITA Sixth Schedule');

CREATE TABLE school_wear_and_tear_pools (
    school_id       bigint      NOT NULL REFERENCES institutions_institution(id) ON DELETE CASCADE,
    fiscal_year     integer     NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2200),
    class           integer     NOT NULL,
    opening_wdv_ugx bigint      NOT NULL CHECK (opening_wdv_ugx >= 0),
    additions_ugx   bigint      NOT NULL DEFAULT 0 CHECK (additions_ugx >= 0),
    recorded_by     bigint      NOT NULL REFERENCES accounts_user(id),
    recorded_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id, fiscal_year, class)
);

-- +goose Down
DROP TABLE school_wear_and_tear_pools;
DROP TABLE capital_allowance_classes;
ALTER TABLE fin_accounts DROP COLUMN tax_treatment;
