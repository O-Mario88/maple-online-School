-- +goose Up
-- The NCDC Lower Secondary Curriculum Mathematics Syllabus (2019) is now held: Edwin had it fetched from ncdc.go.ug
-- on 24 Dec 2026 (docs/curriculum-ncdc.md, NR1; docs/learning-framework.md). The source library listed it as awaited
-- under a code without a year; it takes the code the other 2019 syllabuses have, with its year and ISBN.
UPDATE curriculum_source_documents
SET code = 'ncdc-lsc-mathematics-2019', year = 2019, isbn = '978-9970-00-111-8', status = 'verified', note = '',
    reviewed_on = DATE '2026-12-24'
WHERE code = 'ncdc-lsc-mathematics-syllabus';

-- +goose Down
UPDATE curriculum_source_documents
SET code = 'ncdc-lsc-mathematics-syllabus', year = NULL, isbn = '', status = 'awaiting',
    note = 'Only the Accelerated Education Programme syllabus is held (NR1).', reviewed_on = NULL
WHERE code = 'ncdc-lsc-mathematics-2019';
