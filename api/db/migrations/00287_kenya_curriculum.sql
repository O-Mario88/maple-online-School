-- +goose Up
-- Kenya's KICD competency-based curriculum (docs/kenya-curriculum-spec.md, step K1), published so a learner anywhere
-- can choose it at sign-up (Edwin, 16 Dec 2026). Maple's Kenyan offering starts at Grade 4: no PP1, PP2 or Grades 1
-- to 3 exist here. All nine grades are modelled; Grades 4 to 9 are open. Senior School (Grades 10 to 12) stays closed
-- until its official pathway combinations are recorded, since an arbitrary trio of subjects is not a valid choice.
--
-- The learning areas are the specification's standard fixtures (Upper Primary: six fixed areas, Kiswahili or Kenya
-- Sign Language, one religious education option; Junior School: seven fixed areas plus the same two choices). They
-- are unverified until checked against each grade's KICD design, so every version stays a draft and every rule says
-- where it came from. Kenyan learning areas are their own subjects, never Uganda's matched by name.

INSERT INTO curriculum_country (code, name, active)
SELECT 'KE', 'Kenya', true WHERE NOT EXISTS (SELECT 1 FROM curriculum_country WHERE code = 'KE');

INSERT INTO curriculum_curriculumtrack (name, display_name, code, status, country_id)
SELECT 'KICD', 'Kenya CBE', 'KE_KICD_CBE', 'published', c.id FROM curriculum_country c WHERE c.code = 'KE';
INSERT INTO curriculum_track_aliases (alias, track_id)
SELECT 'KICD_CBC', id FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE';
INSERT INTO curriculum_jurisdictions (track_id, country_code)
SELECT id, 'KE' FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE';

INSERT INTO curriculum_educationlevel (name, track_id, is_primary)
SELECT l.name, t.id, l.is_primary
FROM (VALUES ('Upper Primary', true, 1), ('Junior School', false, 2), ('Senior School', false, 3)) AS l (name, is_primary, sort),
     curriculum_curriculumtrack t
WHERE t.code = 'KE_KICD_CBE' ORDER BY l.sort;

INSERT INTO curriculum_classlevel (name, level_id, internal_canonical_grade, offered)
SELECT g.name, el.id, g.grade, g.offered
FROM (VALUES
    ('Grade 4', 'Upper Primary', 4, true), ('Grade 5', 'Upper Primary', 5, true), ('Grade 6', 'Upper Primary', 6, true),
    ('Grade 7', 'Junior School', 7, true), ('Grade 8', 'Junior School', 8, true), ('Grade 9', 'Junior School', 9, true),
    ('Grade 10', 'Senior School', 10, false), ('Grade 11', 'Senior School', 11, false), ('Grade 12', 'Senior School', 12, false)
) AS g (name, level, grade, offered)
JOIN curriculum_educationlevel el ON el.name = g.level
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE'
ORDER BY g.grade;

-- One draft version per level, naming its authorities, until KICD's designs are verified.
INSERT INTO curriculum_curriculumversion (version_label, is_active, track_id, education_level_id, display_name, short_name,
    curriculum_authority, exam_authority, qualification, status, basis)
SELECT 'Specification fixture (unverified)', false, t.id, el.id, 'Kenya CBE ' || l.name, 'Kenya CBE ' || l.name,
       'KICD', 'KNEC', l.qualification, 'draft', 'official'
FROM (VALUES ('Upper Primary', 'KPSEA'), ('Junior School', 'KJSEA'), ('Senior School', 'KCBE')) AS l (name, qualification)
JOIN curriculum_educationlevel el ON el.name = l.name
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE';

-- Kenya's learning areas, with KE_ codes of their own.
INSERT INTO curriculum_subject (name, code)
SELECT name, code FROM (VALUES
    ('KE_ENG', 'English'), ('KE_KIS', 'Kiswahili'), ('KE_KSL', 'Kenya Sign Language'), ('KE_MATH', 'Mathematics'),
    ('KE_SCITECH', 'Science and Technology'), ('KE_AGRI', 'Agriculture'), ('KE_SST', 'Social Studies'),
    ('KE_CA', 'Creative Arts'), ('KE_CRE', 'Christian Religious Education'), ('KE_IRE', 'Islamic Religious Education'),
    ('KE_HRE', 'Hindu Religious Education'), ('KE_INT_SCI', 'Integrated Science'), ('KE_PTS', 'Pre-Technical Studies'),
    ('KE_CAS', 'Creative Arts and Sports')
) AS k (code, name);

-- Which grades offer which learning area, and whether it is fixed (compulsory).
INSERT INTO curriculum_subjectcombination (is_core, class_level_id, subject_id)
SELECT o.core, cl.id, s.id
FROM (VALUES
    ('KE_ENG', '{4,5,6,7,8,9}', true), ('KE_KIS', '{4,5,6,7,8,9}', true), ('KE_KSL', '{4,5,6,7,8,9}', false),
    ('KE_MATH', '{4,5,6,7,8,9}', true), ('KE_AGRI', '{4,5,6,7,8,9}', true), ('KE_SST', '{4,5,6,7,8,9}', true),
    ('KE_SCITECH', '{4,5,6}', true), ('KE_CA', '{4,5,6}', true),
    ('KE_INT_SCI', '{7,8,9}', true), ('KE_PTS', '{7,8,9}', true), ('KE_CAS', '{7,8,9}', true),
    ('KE_CRE', '{4,5,6,7,8,9}', false), ('KE_IRE', '{4,5,6,7,8,9}', false), ('KE_HRE', '{4,5,6,7,8,9}', false)
) AS o (code, grades, core)
JOIN curriculum_subject s ON s.code = o.code
JOIN curriculum_classlevel cl ON cl.internal_canonical_grade = ANY (o.grades::int[])
JOIN curriculum_educationlevel el ON el.id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE';

-- One religious education option in every open grade (the only electives there), and Kenya Sign Language only in
-- place of Kiswahili where a school arranges it.
INSERT INTO curriculum_subjectselectionrule (rule_payload, track_id)
SELECT r::jsonb, t.id FROM curriculum_curriculumtrack t, unnest(ARRAY[
    '{"key": "ke-religious-education", "kind": "elective_limit", "classes": ["Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9"], "min_electives": 1, "max_electives": 1, "note": "One religious education option: Christian, Islamic or Hindu Religious Education.", "source": {"document": "kenya-curriculum-spec", "section": "5.1, 5.2", "verified": false}}',
    '{"key": "ke-sign-language", "kind": "alternative", "classes": ["Grade 4", "Grade 5", "Grade 6", "Grade 7", "Grade 8", "Grade 9"], "subject": "KE_KSL", "replaces": ["KE_KIS"], "requires": "approved_accommodation", "note": "Kenya Sign Language in place of Kiswahili for an eligible learner.", "source": {"document": "kenya-curriculum-spec", "section": "5.1, 5.2", "verified": false}}'
]) r WHERE t.code = 'KE_KICD_CBE';

-- +goose Down
DELETE FROM curriculum_subjectselectionrule WHERE track_id IN (SELECT id FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE');
DELETE FROM curriculum_subjectcombination WHERE class_level_id IN (
    SELECT cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id
    JOIN curriculum_curriculumtrack t ON t.id = el.track_id WHERE t.code = 'KE_KICD_CBE');
DELETE FROM curriculum_subject WHERE code LIKE 'KE\_%';
DELETE FROM curriculum_curriculumversion WHERE track_id IN (SELECT id FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE');
DELETE FROM curriculum_classlevel WHERE level_id IN (
    SELECT el.id FROM curriculum_educationlevel el JOIN curriculum_curriculumtrack t ON t.id = el.track_id WHERE t.code = 'KE_KICD_CBE');
DELETE FROM curriculum_educationlevel WHERE track_id IN (SELECT id FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE');
DELETE FROM curriculum_curriculumtrack WHERE code = 'KE_KICD_CBE';
DELETE FROM curriculum_country WHERE code = 'KE' AND NOT EXISTS (SELECT 1 FROM curriculum_curriculumtrack t WHERE t.country_id = curriculum_country.id);
