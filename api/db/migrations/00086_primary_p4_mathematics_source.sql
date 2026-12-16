-- +goose Up
-- N7a (docs/curriculum-ncdc.md section 13): the Primary Four Mathematics Syllabus joins the NCDC books Maple's
-- primary adaptation is made from, under the code the source library (N2) gives it. Read with on-device OCR against
-- the PDF Edwin supplied, as it has no text layer.
INSERT INTO curriculum_source_documents (track_id, code, title, authority, year, isbn, status, reviewed_on)
SELECT t.id, 'ncdc-p4-maths-2010', 'Primary Four Mathematics Syllabus', 'NCDC', 2010, '978-9970-117-40-6', 'verified',
       DATE '2026-12-07'
FROM curriculum_curriculumtrack t
JOIN curriculum_country c ON c.id = t.country_id AND c.code = 'UG'
WHERE t.name = 'NCDC'
ON CONFLICT (track_id, code) DO NOTHING;

-- +goose Down
DELETE FROM curriculum_source_documents WHERE code = 'ncdc-p4-maths-2010';
