-- FIXTURE F1 (labelled): the S1 Mathematics class of "Acceptance High School", taught by acc.teacher.
-- Why: no screen or API gives a class its subject (case J01b, MISSING). Everything else about the school was made in the
-- app. Safe to run again: it adds nothing the second time. Local disposable database only.
WITH school AS (SELECT id FROM institutions_institution WHERE name = 'Acceptance High School'),
     teacher AS (SELECT id FROM accounts_user WHERE email = 'acc.teacher@accept.maple.test'),
     maths AS (SELECT id FROM curriculum_subject WHERE name = 'Mathematics' AND id = 2),
     offered AS (
       INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
       SELECT true, 'Mathematics', school.id, maths.id FROM school, maths
       ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id, institution_id)
INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, institution_subject_id, teacher_id, is_stream)
SELECT 'Mathematics', 'institution', true, now(), stream.class_level_id, offered.institution_id, offered.id, teacher.id, false
FROM offered, teacher, classes_class stream
WHERE stream.institution_id = offered.institution_id AND stream.is_stream AND stream.title = 'S1'
  AND NOT EXISTS (SELECT 1 FROM classes_class c WHERE c.institution_subject_id = offered.id AND c.title = 'Mathematics');
SELECT c.id AS class_id, c.institution_subject_id, count(*) OVER () AS classes FROM classes_class c JOIN institutions_institution i ON i.id = c.institution_id
WHERE i.name = 'Acceptance High School' AND c.title = 'Mathematics';
