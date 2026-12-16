-- +goose Up
-- Kenya's Senior School (Grades 10 to 12) opens, following KICD's own documents, checked 16 Dec 2026 (Edwin: "research
-- and get the right kicd website and verify"):
--   * KICD, "Addendum to Orange Book – Competency Based Curriculum: List of Approved Curriculum Support Materials for
--     Grade 10", https://kicd.ac.ke/wp-content/uploads/2025/12/DOC-20251216-WA0023.pdf: learners take seven learning
--     areas, four core (English, Kiswahili or Kenyan Sign Language, Core Mathematics for STEM learners or Essential
--     Mathematics for the rest, and Community Service Learning) and three chosen for their career path, from the list
--     of Senior School subjects under three pathways.
--   * KICD, Senior School Designs, https://kicd.ac.ke/cbc-materials/curriculum-designs/senior-school-designs/: the
--     three pathways (STEM, Social Sciences, Arts & Sports Science) and the subject categories within them.
-- The Ministry of Education's numbered combinations (offered per school on its selection portal) are not public
-- documents Maple could check, so they are not recorded and no combination of three electives is refused for not
-- being on that list. The Upper Primary and Junior School learning areas K1 recorded match KICD's curriculum design
-- pages for Grades 4 to 9, so their rules now name KICD as their source.

UPDATE curriculum_classlevel cl SET offered = true
FROM curriculum_educationlevel el JOIN curriculum_curriculumtrack t ON t.id = el.track_id
WHERE el.id = cl.level_id AND t.code = 'KE_KICD_CBE' AND cl.internal_canonical_grade IN (10, 11, 12);

UPDATE curriculum_curriculumversion v SET version_label = 'KICD designs (checked 16 Dec 2026)'
FROM curriculum_curriculumtrack t WHERE t.id = v.track_id AND t.code = 'KE_KICD_CBE';

INSERT INTO curriculum_subject (name, code)
SELECT name, code FROM (VALUES
    ('KE_CORE_MATH', 'Core Mathematics'), ('KE_ESS_MATH', 'Essential Mathematics'), ('KE_CSL', 'Community Service Learning'),
    ('KE_SPORTS', 'Sports and Recreation'), ('KE_MUSIC', 'Music and Dance'), ('KE_THEATRE', 'Theatre and Film'),
    ('KE_FINE_ARTS', 'Fine Arts'),
    ('KE_LIT_ENG', 'Literature in English'), ('KE_INDIG', 'Indigenous Languages'), ('KE_FASIHI', 'Fasihi ya Kiswahili'),
    ('KE_SIGN_LANG', 'Sign Language'), ('KE_ARABIC', 'Arabic'), ('KE_FRENCH', 'French'), ('KE_GERMAN', 'German'),
    ('KE_MANDARIN', 'Mandarin Chinese'), ('KE_BUS', 'Business Studies'), ('KE_HIST', 'History and Citizenship'),
    ('KE_GEO', 'Geography'),
    ('KE_BIO', 'Biology'), ('KE_CHEM', 'Chemistry'), ('KE_PHY', 'Physics'), ('KE_GEN_SCI', 'General Science'),
    ('KE_COMP', 'Computer Studies'), ('KE_HOME_SCI', 'Home Science'), ('KE_AVIATION', 'Aviation'),
    ('KE_BUILDING', 'Building Construction'), ('KE_ELECTRICITY', 'Electricity'), ('KE_METALWORK', 'Metalwork'),
    ('KE_POWER_MECH', 'Power Mechanics'), ('KE_WOOD_TECH', 'Wood Technology'), ('KE_MEDIA_TECH', 'Media Technology'),
    ('KE_MARINE', 'Marine and Fisheries Technology')
) AS k (code, name);

-- Grades 10 to 12: the four core subjects, with Core Mathematics and Kenyan Sign Language taken in place of one, and
-- every pathway subject on KICD's list as an elective.
INSERT INTO curriculum_subjectcombination (is_core, class_level_id, subject_id)
SELECT s.code IN ('KE_ENG', 'KE_KIS', 'KE_ESS_MATH', 'KE_CSL'), cl.id, s.id
FROM curriculum_subject s
JOIN curriculum_classlevel cl ON cl.internal_canonical_grade IN (10, 11, 12)
JOIN curriculum_educationlevel el ON el.id = cl.level_id
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.code = 'KE_KICD_CBE'
WHERE s.code IN ('KE_ENG', 'KE_KIS', 'KE_KSL', 'KE_ESS_MATH', 'KE_CORE_MATH', 'KE_CSL',
    'KE_SPORTS', 'KE_MUSIC', 'KE_THEATRE', 'KE_FINE_ARTS',
    'KE_LIT_ENG', 'KE_INDIG', 'KE_FASIHI', 'KE_SIGN_LANG', 'KE_ARABIC', 'KE_FRENCH', 'KE_GERMAN', 'KE_MANDARIN',
    'KE_CRE', 'KE_IRE', 'KE_HRE', 'KE_BUS', 'KE_HIST', 'KE_GEO',
    'KE_BIO', 'KE_CHEM', 'KE_PHY', 'KE_GEN_SCI', 'KE_AGRI', 'KE_COMP', 'KE_HOME_SCI', 'KE_AVIATION', 'KE_BUILDING',
    'KE_ELECTRICITY', 'KE_METALWORK', 'KE_POWER_MECH', 'KE_WOOD_TECH', 'KE_MEDIA_TECH', 'KE_MARINE');

-- KICD is the source of the Grades 4 to 9 rules now that their learning areas are checked against its design pages.
UPDATE curriculum_subjectselectionrule r SET rule_payload = r.rule_payload || jsonb_build_object('source', jsonb_build_object(
    'document', 'KICD Upper Primary and Junior School curriculum designs', 'verified', true, 'checked', '2026-12-16',
    'urls', jsonb_build_array('https://kicd.ac.ke/cbc-materials/curriculum-designs/upper-primary-designs/',
                              'https://kicd.ac.ke/cbc-materials/curriculum-designs/junior-school-designs/')))
FROM curriculum_curriculumtrack t
WHERE t.id = r.track_id AND t.code = 'KE_KICD_CBE' AND r.rule_payload ->> 'key' IN ('ke-religious-education', 'ke-sign-language');

INSERT INTO curriculum_subjectselectionrule (rule_payload, track_id)
SELECT r.payload || jsonb_build_object('source', jsonb_build_object(
    'document', 'KICD Addendum to Orange Book, List of Approved Curriculum Support Materials for Grade 10; KICD Senior School Designs',
    'verified', true, 'checked', '2026-12-16',
    'urls', jsonb_build_array('https://kicd.ac.ke/wp-content/uploads/2025/12/DOC-20251216-WA0023.pdf',
                              'https://kicd.ac.ke/cbc-materials/curriculum-designs/senior-school-designs/'))), t.id
FROM curriculum_curriculumtrack t, (VALUES
    ('{"key": "ke-senior-electives", "kind": "elective_limit", "classes": ["Grade 10", "Grade 11", "Grade 12"], "min_electives": 3, "max_electives": 3, "note": "Three learning areas chosen for the learner''s career path, beside the four core ones."}'::jsonb),
    ('{"key": "ke-senior-mathematics", "kind": "alternative", "classes": ["Grade 10", "Grade 11", "Grade 12"], "subject": "KE_CORE_MATH", "replaces": ["KE_ESS_MATH"], "note": "Core Mathematics for learners pursuing the STEM pathway, in place of Essential Mathematics."}'::jsonb),
    ('{"key": "ke-senior-sign-language", "kind": "alternative", "classes": ["Grade 10", "Grade 11", "Grade 12"], "subject": "KE_KSL", "replaces": ["KE_KIS"], "requires": "approved_accommodation", "note": "Kenyan Sign Language in place of Kiswahili for an eligible learner."}'::jsonb),
    ('{"key": "ke-senior-pathways", "kind": "pathways", "classes": ["Grade 10", "Grade 11", "Grade 12"], "pathways": [
        {"name": "Arts and Sports Science", "subjects": ["KE_SPORTS", "KE_MUSIC", "KE_THEATRE", "KE_FINE_ARTS"]},
        {"name": "Social Sciences", "subjects": ["KE_LIT_ENG", "KE_INDIG", "KE_FASIHI", "KE_SIGN_LANG", "KE_ARABIC", "KE_FRENCH", "KE_GERMAN", "KE_MANDARIN", "KE_CRE", "KE_IRE", "KE_HRE", "KE_BUS", "KE_HIST", "KE_GEO"]},
        {"name": "STEM", "mathematics": "KE_CORE_MATH", "subjects": ["KE_BIO", "KE_CHEM", "KE_PHY", "KE_GEN_SCI", "KE_AGRI", "KE_COMP", "KE_HOME_SCI", "KE_AVIATION", "KE_BUILDING", "KE_ELECTRICITY", "KE_METALWORK", "KE_POWER_MECH", "KE_WOOD_TECH", "KE_MEDIA_TECH", "KE_MARINE"]}
      ], "note": "KICD''s three Senior School pathways and the subjects listed under each."}'::jsonb)
) AS r (payload)
WHERE t.code = 'KE_KICD_CBE';

-- +goose Down
DELETE FROM curriculum_subjectselectionrule r USING curriculum_curriculumtrack t
WHERE t.id = r.track_id AND t.code = 'KE_KICD_CBE' AND r.rule_payload ->> 'key' LIKE 'ke-senior-%';
UPDATE curriculum_subjectselectionrule r SET rule_payload = r.rule_payload || '{"source": {"document": "kenya-curriculum-spec", "section": "5.1, 5.2", "verified": false}}'::jsonb
FROM curriculum_curriculumtrack t
WHERE t.id = r.track_id AND t.code = 'KE_KICD_CBE' AND r.rule_payload ->> 'key' IN ('ke-religious-education', 'ke-sign-language');
DELETE FROM curriculum_subjectcombination sc USING curriculum_classlevel cl, curriculum_educationlevel el, curriculum_curriculumtrack t
WHERE cl.id = sc.class_level_id AND el.id = cl.level_id AND t.id = el.track_id AND t.code = 'KE_KICD_CBE'
  AND cl.internal_canonical_grade IN (10, 11, 12);
DELETE FROM curriculum_subject WHERE code IN ('KE_CORE_MATH', 'KE_ESS_MATH', 'KE_CSL', 'KE_SPORTS', 'KE_MUSIC', 'KE_THEATRE',
    'KE_FINE_ARTS', 'KE_LIT_ENG', 'KE_INDIG', 'KE_FASIHI', 'KE_SIGN_LANG', 'KE_ARABIC', 'KE_FRENCH', 'KE_GERMAN',
    'KE_MANDARIN', 'KE_BUS', 'KE_HIST', 'KE_GEO', 'KE_BIO', 'KE_CHEM', 'KE_PHY', 'KE_GEN_SCI', 'KE_COMP', 'KE_HOME_SCI',
    'KE_AVIATION', 'KE_BUILDING', 'KE_ELECTRICITY', 'KE_METALWORK', 'KE_POWER_MECH', 'KE_WOOD_TECH', 'KE_MEDIA_TECH',
    'KE_MARINE');
UPDATE curriculum_curriculumversion v SET version_label = 'Specification fixture (unverified)'
FROM curriculum_curriculumtrack t WHERE t.id = v.track_id AND t.code = 'KE_KICD_CBE';
UPDATE curriculum_classlevel cl SET offered = false
FROM curriculum_educationlevel el JOIN curriculum_curriculumtrack t ON t.id = el.track_id
WHERE el.id = cl.level_id AND t.code = 'KE_KICD_CBE' AND cl.internal_canonical_grade IN (10, 11, 12);
