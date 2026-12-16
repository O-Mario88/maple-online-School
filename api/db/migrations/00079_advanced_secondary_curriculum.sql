-- +goose Up
-- N5a (docs/curriculum-ncdc.md section 11): the Advanced Secondary Curriculum 2025 becomes the level's active
-- curriculum as its syllabuses are imported, and gains the generic skills, values and cross-cutting issues every 2025
-- syllabus lists in its opening pages (Biology Syllabus pp. 3–4). Unlike the Lower Secondary framework, the
-- syllabuses keep mathematical computation and ICT proficiency apart and add diversity and multicultural skills.
-- The indicators are Maple's wording of the syllabuses' own.
UPDATE curriculum_curriculumversion v
SET status = 'active', is_active = true
FROM curriculum_educationlevel el
WHERE el.id = v.education_level_id AND el.name = 'Advanced Secondary' AND v.version_label = 'Curriculum 2025';

CREATE TEMP TABLE seed_asc_elements (kind text, code text, name text, summary text, indicators text[], assessed boolean, position int, pages text) ON COMMIT DROP;
INSERT INTO seed_asc_elements VALUES
  ('generic_skill', 'critical-thinking', 'Critical thinking and problem-solving', 'Investigation, analysis, reasoning, evaluation and decision-making.',
   '{"Plan and carry out investigations","Sort and analyse information","Identify problems and propose solutions","Predict outcomes and make reasoned decisions","Evaluate different solutions"}', true, 1, '3'),
  ('generic_skill', 'cooperation', 'Co-operation and self-directed learning', 'Teamwork, independent learning, persistence and time management.',
   '{"Work effectively in diverse teams","Interact effectively with others","Take responsibility for own learning","Work independently with persistence","Manage goals and time"}', true, 2, '3'),
  ('generic_skill', 'creativity', 'Creativity and innovation', 'Developing ideas, exploring alternatives and designing solutions.',
   '{"Use imagination to explore possibilities","Work with others to generate ideas","Suggest and develop new solutions","Try out innovative alternatives","Look for patterns and make generalisations"}', true, 3, '3'),
  ('generic_skill', 'communication', 'Communication', 'Listening, speaking, reading, writing and presenting ideas.',
   '{"Listen attentively and with comprehension","Talk confidently and explain ideas and opinions clearly","Read accurately and fluently","Write and present information coherently","Use a range of media to communicate ideas"}', true, 4, '3'),
  ('generic_skill', 'mathematics', 'Mathematical computation', 'Numeracy, data interpretation and reasoning with numbers.',
   '{"Use numbers and measurements accurately","Interpret and interrogate mathematical data","Use mathematics to justify and support decisions"}', true, 5, '3'),
  ('generic_skill', 'diversity', 'Diversity and multicultural skills', 'Valuing cultures and responding respectfully to people of all backgrounds.',
   '{"Appreciate cultural diversity","Respond respectfully to people of all cultures","Respect positive cultural practices","Value ethnicity as a source of creativity and innovation"}', true, 6, '3'),
  ('generic_skill', 'ict', 'ICT proficiency', 'Using technology to create, process, share and refine work.',
   '{"Use technology to create, manipulate and process information","Use technology to collaborate, communicate and refine work"}', true, 7, '3'),
  -- Values, from the Uganda National Ethics and Values Policy (2013): developed through the outcomes, never scored.
  ('value', 'respect', 'Respect for humanity and the environment', '', '{}', false, 1, '4'),
  ('value', 'honesty', 'Honesty and truthfulness', '', '{}', false, 2, '4'),
  ('value', 'justice', 'Justice and fairness', '', '{}', false, 3, '4'),
  ('value', 'hard-work', 'Hard work for self-reliance', '', '{}', false, 4, '4'),
  ('value', 'integrity', 'Integrity', '', '{}', false, 5, '4'),
  ('value', 'creativity', 'Creativity and innovativeness', '', '{}', false, 6, '4'),
  ('value', 'social-responsibility', 'Social responsibility', '', '{}', false, 7, '4'),
  ('value', 'social-harmony', 'Social harmony', '', '{}', false, 8, '4'),
  ('value', 'national-unity', 'National unity', '', '{}', false, 9, '4'),
  ('value', 'patriotism', 'National consciousness and patriotism', '', '{}', false, 10, '4'),
  ('cross_cutting_issue', 'environment', 'Environmental awareness', 'Protecting the environment and acting on climate change.', '{}', true, 1, '4'),
  ('cross_cutting_issue', 'health', 'Health awareness', 'Major health challenges, sanitation, clean water, hygiene and their prevention.', '{}', true, 2, '4'),
  ('cross_cutting_issue', 'life-skills', 'Life skills', 'Informed decisions, healthy behaviour, managing risk and coping with stress.', '{}', true, 3, '4'),
  ('cross_cutting_issue', 'mixed-abilities', 'Mixed abilities and involvement', 'Gender mainstreaming and including learners with special learning needs.', '{}', true, 4, '4'),
  ('cross_cutting_issue', 'socio-economic', 'Socio-economic challenges', 'Poverty, energy, population growth, unemployment and other challenges facing Uganda.', '{}', true, 5, '4'),
  ('cross_cutting_issue', 'citizenship', 'Citizenship and patriotism', 'Diversity, equality, democracy, the right to be heard and fair treatment.', '{}', true, 6, '4');

INSERT INTO curriculum_framework_elements (version_id, kind, code, name, summary, indicators, assessed, position, source_document_id, pages)
SELECT v.id, s.kind, s.code, s.name, s.summary, s.indicators, s.assessed, s.position, d.id, s.pages
FROM seed_asc_elements s
JOIN curriculum_curriculumversion v ON v.version_label = 'Curriculum 2025'
JOIN curriculum_educationlevel el ON el.id = v.education_level_id AND el.name = 'Advanced Secondary'
JOIN curriculum_curriculumtrack t ON t.id = el.track_id AND t.name = 'NCDC'
JOIN curriculum_country c ON c.id = t.country_id AND c.code = 'UG'
LEFT JOIN curriculum_source_documents d ON d.track_id = t.id AND d.code = 'ncdc-asc-biology-2025'
ON CONFLICT (version_id, kind, code) DO NOTHING;

-- +goose Down
DELETE FROM curriculum_framework_elements e
USING curriculum_curriculumversion v, curriculum_educationlevel el
WHERE e.version_id = v.id AND el.id = v.education_level_id AND el.name = 'Advanced Secondary'
  AND v.version_label = 'Curriculum 2025';
UPDATE curriculum_curriculumversion v
SET status = 'draft', is_active = false
FROM curriculum_educationlevel el
WHERE el.id = v.education_level_id AND el.name = 'Advanced Secondary' AND v.version_label = 'Curriculum 2025';
