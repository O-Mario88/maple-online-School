-- +goose Up
-- Schools' payroll rules (Edwin's school payroll spec, 12 Dec 2026; phase 29a). Each school is its own employer and
-- taxpayer: its tax profile (legal form, URA TIN, NSSF employer code, VAT, any exemption ruling and the month it
-- collects Local Service Tax) is recorded by one finance officer and verified by another before payroll opens. PAYE
-- bands, NSSF rates and the Local Service Tax scale are effective-dated rows, so each July's Finance Act changes data.
CREATE TABLE institution_tax_profiles (
    school_id            bigint      PRIMARY KEY REFERENCES institutions_institution(id) ON DELETE CASCADE,
    legal_form           text        NOT NULL CHECK (legal_form IN ('COMPANY', 'SOLE_PROPRIETOR', 'EXEMPT_ORGANISATION')),
    tin                  text        NOT NULL CHECK (tin ~ '^[0-9]{10}$'),
    nssf_employer_code   text        NOT NULL CHECK (length(nssf_employer_code) BETWEEN 3 AND 30),
    vat_registered       boolean     NOT NULL DEFAULT false,
    exemption_ruling_ref text        NOT NULL DEFAULT '' CHECK (length(exemption_ruling_ref) <= 60),
    exemption_expires_on date,
    -- 0: Local Service Tax in four instalments, July to October; 1-12: all of it in that month.
    lst_month            integer     NOT NULL DEFAULT 0 CHECK (lst_month BETWEEN 0 AND 12),
    recorded_by          bigint      NOT NULL REFERENCES accounts_user(id),
    recorded_at          timestamptz NOT NULL DEFAULT now(),
    verified_by          bigint      REFERENCES accounts_user(id),
    verified_at          timestamptz,
    CHECK ((verified_by IS NULL) = (verified_at IS NULL)),
    CONSTRAINT institution_tax_profiles_two_people CHECK (verified_by IS NULL OR verified_by <> recorded_by),
    -- A 0% income tax needs URA's Sec. 2(bb)/21 ruling and its expiry; it never exempts PAYE or NSSF.
    CONSTRAINT institution_tax_profiles_exemption CHECK (legal_form <> 'EXEMPT_ORGANISATION'
        OR (exemption_ruling_ref <> '' AND exemption_expires_on IS NOT NULL))
);

CREATE TABLE paye_rate_bands (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    residency      text   NOT NULL CHECK (residency IN ('RESIDENT', 'NON_RESIDENT')),
    effective_from date   NOT NULL,
    effective_to   date,
    lower_ugx      bigint NOT NULL CHECK (lower_ugx >= 0),
    base_tax_ugx   bigint NOT NULL CHECK (base_tax_ugx >= 0),
    rate_bp        integer NOT NULL CHECK (rate_bp BETWEEN 0 AND 10000),
    source         text   NOT NULL CHECK (length(source) BETWEEN 1 AND 200),
    CHECK (effective_to IS NULL OR effective_to > effective_from),
    UNIQUE (residency, effective_from, lower_ugx)
);

CREATE TABLE nssf_rates (
    effective_from  date    PRIMARY KEY,
    employee_bp     integer NOT NULL CHECK (employee_bp BETWEEN 0 AND 10000),
    employer_bp     integer NOT NULL CHECK (employer_bp BETWEEN 0 AND 10000),
    source          text    NOT NULL CHECK (length(source) BETWEEN 1 AND 200)
);

CREATE TABLE lst_scale (
    effective_from date   NOT NULL,
    lower_ugx      bigint NOT NULL CHECK (lower_ugx >= 0),
    annual_ugx     bigint NOT NULL CHECK (annual_ugx >= 0),
    source         text   NOT NULL CHECK (length(source) BETWEEN 1 AND 200),
    PRIMARY KEY (effective_from, lower_ugx)
);

-- Edwin's FY 2026/27 seed (Income Tax (Amendment) Act 2026, from 1 July 2026), cross-checked with PwC's 2026/27 tax
-- data card; the 10% above UGX 10m is folded into the top band (33,750 + 30% of 9,515,000 = 2,888,250, then 40%).
-- The non-resident schedule beyond its first band (10% to 335,000) isn't confirmed, so non-resident staff wait for it.
INSERT INTO paye_rate_bands (residency, effective_from, lower_ugx, base_tax_ugx, rate_bp, source) VALUES
    ('RESIDENT', '2026-07-01', 0, 0, 0, 'Income Tax (Amendment) Act 2026, Third Schedule; Edwin 12 Dec 2026'),
    ('RESIDENT', '2026-07-01', 335000, 0, 2000, 'Income Tax (Amendment) Act 2026, Third Schedule; Edwin 12 Dec 2026'),
    ('RESIDENT', '2026-07-01', 410000, 15000, 2500, 'Income Tax (Amendment) Act 2026, Third Schedule; Edwin 12 Dec 2026'),
    ('RESIDENT', '2026-07-01', 485000, 33750, 3000, 'Income Tax (Amendment) Act 2026, Third Schedule; Edwin 12 Dec 2026'),
    ('RESIDENT', '2026-07-01', 10000000, 2888250, 4000, 'Income Tax (Amendment) Act 2026, Third Schedule; Edwin 12 Dec 2026');
INSERT INTO nssf_rates (effective_from, employee_bp, employer_bp, source) VALUES
    ('2000-01-01', 500, 1000, 'NSSF Act Cap. 230, s.11; Edwin 12 Dec 2026');
-- The Local Governments (Amendment) Act 2008 scale: the year's tax by monthly gross.
INSERT INTO lst_scale (effective_from, lower_ugx, annual_ugx, source) VALUES
    ('2008-07-01', 0, 0, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 100001, 5000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 200001, 10000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 300001, 20000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 400001, 30000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 500001, 40000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 600001, 60000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 700001, 70000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 800001, 80000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 900001, 90000, 'Local Governments (Amendment) Act 2008, Seventh Schedule'),
    ('2008-07-01', 1000001, 100000, 'Local Governments (Amendment) Act 2008, Seventh Schedule');

-- +goose Down
DROP TABLE lst_scale;
DROP TABLE nssf_rates;
DROP TABLE paye_rate_bands;
DROP TABLE institution_tax_profiles;
