-- +goose Up
-- The kinds of written work the teacher's activity form offers beside an Activity of Integration (Edwin's
-- specification of 24 December 2026, section 1). Each is worked, marked and counted exactly as one; format is only
-- what it is called and set as. '' is an Activity of Integration itself. A comparison table and a research report
-- are evidence learners can already hand in as words and figures.
ALTER TABLE learning_activities
    ADD COLUMN format text NOT NULL DEFAULT '' CHECK (format IN ('', 'research', 'case_study', 'book_report', 'video', 'past_paper', 'group_assignment')),
    ADD CONSTRAINT learning_activities_format_kind CHECK (format = '' OR kind = 'integration');
ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_evidence_kinds_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_evidence_kinds_check CHECK (evidence_kinds <@ ARRAY[
    'written_report', 'data_calculations', 'observations', 'recommended_solution', 'analysis', 'conclusion',
    'comparison_table', 'research_report']::text[]);

-- +goose Down
UPDATE learning_activities SET evidence_kinds = array_remove(array_remove(evidence_kinds, 'comparison_table'), 'research_report')
WHERE evidence_kinds && ARRAY['comparison_table', 'research_report']::text[];
ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_evidence_kinds_check;
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_evidence_kinds_check CHECK (evidence_kinds <@ ARRAY[
    'written_report', 'data_calculations', 'observations', 'recommended_solution', 'analysis', 'conclusion']::text[]);
ALTER TABLE learning_activities DROP CONSTRAINT learning_activities_format_kind, DROP COLUMN format;
