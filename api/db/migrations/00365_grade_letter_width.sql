-- +goose Up
-- A report mark is graded on the school's own grading scale when it has one in use for the class's level
-- (school_grading_scales, 00364). A band of that scale is named in up to twelve characters ("Distinction",
-- "Division 1"), so the stored grade must hold twelve, not five.
ALTER TABLE grading_subjectgrade ALTER COLUMN grade_letter TYPE varchar(12);
ALTER TABLE grading_reportcard ALTER COLUMN overall_grade_letter TYPE varchar(12);

-- +goose Down
ALTER TABLE grading_reportcard ALTER COLUMN overall_grade_letter TYPE varchar(5) USING left(overall_grade_letter, 5);
ALTER TABLE grading_subjectgrade ALTER COLUMN grade_letter TYPE varchar(5) USING left(grade_letter, 5);
