-- +goose Up
-- Each curriculum's national calendar (Edwin, 23 Dec 2026: an independent learner's year ends once its terms or
-- semesters do). One row per term of a year; level_id NULL is the calendar of every level, and a row for a level
-- replaces that term for it (Kenya 2027 ends Senior School's Term 1 a week early).
CREATE TABLE curriculum_terms (
    id        bigserial PRIMARY KEY,
    track_id  bigint   NOT NULL REFERENCES curriculum_curriculumtrack(id) ON DELETE CASCADE,
    level_id  bigint   REFERENCES curriculum_educationlevel(id) ON DELETE CASCADE,
    year      smallint NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    number    smallint NOT NULL CHECK (number BETWEEN 1 AND 4),
    name      text     NOT NULL CHECK (name <> '' AND length(name) <= 40),
    starts_on date     NOT NULL,
    ends_on   date     NOT NULL,
    source    text     NOT NULL CHECK (source <> '' AND length(source) <= 300),
    CHECK (ends_on > starts_on),
    CONSTRAINT curriculum_terms_no_overlap EXCLUDE USING gist (
        track_id WITH =, (coalesce(level_id, 0)) WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
);
CREATE UNIQUE INDEX curriculum_terms_one ON curriculum_terms (track_id, coalesce(level_id, 0), year, number);

INSERT INTO curriculum_terms (track_id, level_id, year, number, name, starts_on, ends_on, source)
SELECT t.id, l.id, v.year, v.number, 'Term ' || v.number, v.starts::date, v.ends::date, v.source
FROM (VALUES
    ('UG_CBC', NULL, 2026, 1, '2026-02-10', '2026-05-01', 'MoES 2026 calendar (ADM/085/157/01), Term 1 start revised to 10 Feb'),
    ('UG_CBC', NULL, 2026, 2, '2026-05-25', '2026-08-21', 'MoES 2026 calendar (ADM/085/157/01)'),
    ('UG_CBC', NULL, 2026, 3, '2026-09-14', '2026-12-04', 'MoES 2026 calendar (ADM/085/157/01)'),
    ('UG_CBC', NULL, 2027, 1, '2027-02-01', '2027-04-30', 'MoES 2027 calendar, circular of 23 Nov 2026'),
    ('UG_CBC', NULL, 2027, 2, '2027-05-24', '2027-08-20', 'MoES 2027 calendar, circular of 23 Nov 2026'),
    ('UG_CBC', NULL, 2027, 3, '2027-09-13', '2027-12-03', 'MoES 2027 calendar, circular of 23 Nov 2026'),
    ('KE_KICD_CBE', NULL, 2026, 1, '2026-01-05', '2026-04-02', 'Kenya MoE 2026 term dates'),
    ('KE_KICD_CBE', NULL, 2026, 2, '2026-04-27', '2026-07-31', 'Kenya MoE 2026 term dates'),
    ('KE_KICD_CBE', NULL, 2026, 3, '2026-08-24', '2026-10-23', 'Kenya MoE 2026 term dates'),
    ('KE_KICD_CBE', NULL, 2027, 1, '2027-01-04', '2027-04-09', 'Kenya MoE 2027 calendar, circular of 19 Oct 2026'),
    ('KE_KICD_CBE', 'Senior School', 2027, 1, '2027-01-04', '2027-04-02', 'Kenya MoE 2027 calendar, circular of 19 Oct 2026 (senior schools)'),
    ('KE_KICD_CBE', NULL, 2027, 2, '2027-05-03', '2027-07-30', 'Kenya MoE 2027 calendar, circular of 19 Oct 2026'),
    ('KE_KICD_CBE', NULL, 2027, 3, '2027-08-30', '2027-11-05', 'Kenya MoE 2027 calendar, circular of 19 Oct 2026')
) AS v(track, level, year, number, starts, ends, source)
JOIN curriculum_curriculumtrack t ON t.code = v.track
LEFT JOIN curriculum_educationlevel l ON l.track_id = t.id AND l.name = v.level
WHERE v.level IS NULL OR l.id IS NOT NULL;

-- +goose Down
DROP TABLE curriculum_terms;
