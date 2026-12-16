-- +goose Up
-- A fee item says who pays it: every learner, boarders or day scholars (Fees & Finance shows "All Students" or
-- "Boarding Students"). An item without a class level may be for every primary or every secondary class
-- (grade_group), as the school's ICT fee is for secondary learners only. Billing a class still uses the items the
-- bursar chooses; these say what each item is for.
ALTER TABLE fin_fee_items
    ADD COLUMN applies_to  text NOT NULL DEFAULT 'all' CHECK (applies_to IN ('all', 'boarding', 'day')),
    ADD COLUMN grade_group text CHECK (grade_group IN ('Primary', 'Secondary'));

-- +goose Down
ALTER TABLE fin_fee_items DROP COLUMN grade_group, DROP COLUMN applies_to;
