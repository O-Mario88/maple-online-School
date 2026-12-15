-- +goose Up
-- The wear-and-tear pools fixed at each fiscal year's end (the audit and tax spec, Tier 3; phase 27k). The year-end
-- provision records each class's pool once, and later years start from its closing value, so a register changed
-- afterwards can't move a year already returned. Rows never change.
CREATE TABLE tax_asset_pools (
    year_start           date     NOT NULL CHECK (extract(month FROM year_start) = 7 AND extract(day FROM year_start) = 1),
    fiscal_year          text     NOT NULL,
    tax_class            smallint NOT NULL CHECK (tax_class IN (1, 2, 3)),
    opening_ugx          bigint   NOT NULL CHECK (opening_ugx >= 0),
    additions_ugx        bigint   NOT NULL CHECK (additions_ugx >= 0),
    disposals_ugx        bigint   NOT NULL CHECK (disposals_ugx >= 0),
    allowance_ugx        bigint   NOT NULL CHECK (allowance_ugx >= 0),
    balancing_charge_ugx bigint   NOT NULL CHECK (balancing_charge_ugx >= 0),
    closing_ugx          bigint   NOT NULL CHECK (closing_ugx >= 0),
    fixed_at             timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (year_start, tax_class)
);
CREATE TRIGGER tax_asset_pools_immutable BEFORE UPDATE OR DELETE ON tax_asset_pools
    FOR EACH ROW EXECUTE FUNCTION fin_immutable();

-- +goose Down
DROP TABLE tax_asset_pools;
