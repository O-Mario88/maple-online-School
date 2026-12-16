-- +goose Up
-- The provisional corporate tax audits (Edwin's audit spec, 12 Dec 2026, section 3 Tier 2; phase 27j), recorded once
-- a fiscal year each by the day's audit run. Month 6 (day 15) projects the year's tax from the months so far: the
-- estimate, and its first instalment of half. Month 11 (day 10) checks the projection against that estimate with the
-- 90% shield: the floor, the shortfall and the 20% penal tax it would carry, the revised second instalment and
-- whether the tax reserve bank (1008) holds enough to pay it.
CREATE TABLE cit_provisional_audits (
    id                   bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fiscal_year          text        NOT NULL CHECK (fiscal_year ~ '^FY[0-9]{4}-[0-9]{2}$'),
    stage                text        NOT NULL CHECK (stage IN ('M6', 'M11')),
    day                  date        NOT NULL,
    months_actual        integer     NOT NULL CHECK (months_actual BETWEEN 1 AND 12),
    tax_ytd_ugx          bigint      NOT NULL CHECK (tax_ytd_ugx >= 0),
    projection_ugx       bigint      NOT NULL CHECK (projection_ugx >= 0),
    estimate_ugx         bigint      NOT NULL CHECK (estimate_ugx >= 0),
    first_instalment_ugx bigint      NOT NULL CHECK (first_instalment_ugx >= 0),
    floor_ugx            bigint      NOT NULL DEFAULT 0 CHECK (floor_ugx >= 0),
    shortfall_ugx        bigint      NOT NULL DEFAULT 0 CHECK (shortfall_ugx >= 0),
    penal_tax_ugx        bigint      NOT NULL DEFAULT 0 CHECK (penal_tax_ugx >= 0),
    revised_second_ugx   bigint      NOT NULL DEFAULT 0 CHECK (revised_second_ugx >= 0),
    reserve_ugx          bigint      NOT NULL DEFAULT 0,
    revision_required    boolean     NOT NULL DEFAULT false,
    recorded_at          timestamptz NOT NULL DEFAULT now(),
    UNIQUE (fiscal_year, stage)
);

-- +goose Down
DROP TABLE cit_provisional_audits;
