-- +goose Up
-- A Kenyan Senior School's pathway tier (docs/kenya-assessment-chain.md, A6; Edwin's specification of 16 Dec 2026):
-- a triple-pathway school offers all three of KICD's pathways, and a dual-pathway school offers STEM and one other.
-- Pathways are kept in KICD's order (STEM, Social Sciences, Arts and Sports Science), so each allowed set has one
-- spelling.
CREATE TABLE school_senior_pathways (
    institution_id bigint PRIMARY KEY REFERENCES institutions_institution(id) ON DELETE CASCADE,
    tier           text NOT NULL CHECK (tier IN ('DUAL_PATHWAY', 'TRIPLE_PATHWAY')),
    pathways       text[] NOT NULL,
    updated_by     bigint REFERENCES accounts_user(id) ON DELETE SET NULL,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    CHECK ((tier = 'TRIPLE_PATHWAY' AND pathways = '{STEM,SOCIAL_SCIENCES,ARTS_SPORTS_SCIENCE}')
        OR (tier = 'DUAL_PATHWAY' AND pathways IN ('{STEM,SOCIAL_SCIENCES}', '{STEM,ARTS_SPORTS_SCIENCE}')))
);

-- +goose Down
DROP TABLE school_senior_pathways;
