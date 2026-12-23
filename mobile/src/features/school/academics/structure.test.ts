import { academicStructure as sample } from '@/mock/school-academics';

import { calendarPanel, capacityBars, gradingPanel, importedLine, matrix, MATRIX_PAGE_SIZE, overview, shortDates, startLevel, termProgress, tiles, verificationLabel } from './structure';

const TODAY = new Date('2026-12-23T09:00:00+03:00');
const oLevel = sample.levels.find((l) => l.label === 'O-Level')!;

describe('the Academic Structure page’s figures', () => {
  it('counts the seven tiles as the design does', () => {
    const t = tiles(sample);
    expect(t.map((x) => [x.label, x.count, x.caption])).toEqual([
      ['Campuses', 2, 'Main & Annex · Active'],
      ['Academic Years', 3, '2026 Active'],
      ['Terms / Semesters', 3, 'Term 3 Running'],
      ['Grade Streams', 14, 'P4–S6 Streams'],
      ['Subjects Matrix', 24, 'Uganda CBC Mapped'],
      ['Grading Scales', 3, 'Primary, O-Level, A-Level'],
      ['Competency Framework', 4, 'RACE Rubric + 3 more'],
    ]);
  });

  it('opens on the level most learners are in', () => {
    expect(startLevel(sample)).toBe(oLevel.id);
    expect(startLevel({ ...sample, levels: [] })).toBe('all');
  });

  it('opens the O-Level matrix on the design’s seven subjects, in its order', () => {
    const m = matrix(sample, { level: oLevel.id, query: '', page: 1 });
    expect(m.columns.map((c) => c.name)).toEqual(['S1', 'S2', 'S3', 'S4']);
    expect(m.rows).toHaveLength(MATRIX_PAGE_SIZE);
    expect(m.rows.map((r) => r.title)).toEqual([
      'Mathematics (MTC-101)',
      'English Language (ENG-102)',
      'Biology (BIO-201)',
      'Physics (PHY-202)',
      'Chemistry (CHE-203)',
      'ICT & Computing (ICT-301)',
      'Agriculture (AGR-304)',
    ]);
    expect(m.total).toBe(15);
    expect(m.pages).toBe(3);
    expect(m.footer).toBe('Showing 7 of 15 subjects · 100% mapped to the Uganda CBC Lower Secondary curriculum');
  });

  it('draws core, elective and not-offered cells, and a week’s periods', () => {
    const m = matrix(sample, { level: oLevel.id, query: '', page: 1 });
    const ict = m.rows.find((r) => r.code === 'ICT-301')!;
    expect(ict.cells.map((c) => c.status)).toEqual(['core', 'core', 'elective', 'elective']);
    expect(ict.cells[0].locked).toBe(false);
    expect(ict.department).toBe('Technology');
    expect(ict.periods).toBe('3');
    const agr = m.rows.find((r) => r.code === 'AGR-304')!;
    expect(agr.cells.map((c) => c.status)).toEqual(['none', 'none', 'elective', 'elective']);
    const maths = m.rows[0];
    expect(maths.cells.every((c) => c.status === 'core' && c.locked)).toBe(true);
    expect(maths.periods).toBe('6');
  });

  it('says where each subject’s material stands, never calling Maple’s own NCDC’s', () => {
    const m = matrix(sample, { level: oLevel.id, query: '', page: 1 });
    expect(m.rows.find((r) => r.code === 'BIO-201')!.standing).toEqual({ key: 'verified', label: 'NCDC Verified' });
    expect(m.rows.find((r) => r.code === 'MTC-101')!.standing).toEqual({ key: 'adapted', label: 'CBC Enhanced' });
    expect(verificationLabel('awaiting', 'UG')).toBe('Awaiting syllabus');
    expect(verificationLabel('verified', 'KE')).toBe('KICD Verified');
  });

  it('searches by name or code and pages the rest', () => {
    expect(matrix(sample, { level: oLevel.id, query: 'bio', page: 1 }).rows.map((r) => r.code)).toEqual(['BIO-201']);
    expect(matrix(sample, { level: oLevel.id, query: 'kis-501', page: 1 }).rows.map((r) => r.name)).toEqual(['Kiswahili']);
    const last = matrix(sample, { level: oLevel.id, query: '', page: 3 });
    expect(last.rows).toHaveLength(1);
    expect(last.footer.startsWith('Showing 1 of 15 subjects')).toBe(true);
  });

  it('sums each level up when every level is shown', () => {
    const m = matrix(sample, { level: 'all', query: '', page: 1 });
    expect(m.columns.map((c) => c.name)).toEqual(['Primary', 'O-Level', 'A-Level']);
    expect(m.total).toBe(24);
    const maths = m.rows.find((r) => r.code === 'MTC-101')!;
    expect(maths.cells.map((c) => c.status)).toEqual(['core', 'core', 'absent']);
    expect(maths.periods).toBe('6–7');
    // Primary's syllabus is verified and O-Level's is Maple's own, so the row takes the lower standing.
    expect(maths.standing.key).toBe('adapted');
    const ict = m.rows.find((r) => r.code === 'ICT-301')!;
    expect(ict.cells.map((c) => c.status)).toEqual(['absent', 'mixed', 'absent']);
  });

  it('lists the subjects a level could still take up', () => {
    const m = matrix(sample, { level: oLevel.id, query: '', page: 1 });
    expect(m.unmapped.map((s) => s.name)).toContain('French');
    expect(m.unmapped.map((s) => s.name)).not.toContain('Agriculture');
    // General Science is arranged for a learner who needs it, never offered to a class.
    expect(m.unmapped.map((s) => s.name)).not.toContain('General Science');
  });

  it('keeps apart the subjects a school arranges for one learner at a time', () => {
    const m = matrix(sample, { level: oLevel.id, query: '', page: 1 });
    expect(m.arranged.map((s) => s.name).sort()).toEqual(['General Science', 'Sign Language']);
    expect(m.total).toBe(15); // they are no row of the matrix, which lists what classes take
    const primary = sample.levels.find((l) => l.label.startsWith('Primary'))!;
    expect(matrix(sample, { level: primary.id, query: '', page: 1 }).arranged).toEqual([]);
    expect(matrix(sample, { level: 'all', query: '', page: 1 }).arranged).toHaveLength(2);
  });

  it('works a term’s progress out as the API does', () => {
    expect(termProgress('2026-10-24', '2027-01-22', TODAY)).toBe(67);
    expect(termProgress('2026-02-02', '2026-05-01', TODAY)).toBe(100);
    expect(termProgress('2027-02-08', '2027-05-01', TODAY)).toBe(0);
    expect(shortDates('2026-10-24', '2027-01-22')).toBe('Oct 24 – Jan 22');
  });

  it('draws the calendar: finished terms, the running one and the fullest streams', () => {
    const c = calendarPanel(sample, TODAY);
    expect(c.title).toBe('Academic Year 2026');
    expect(c.segments).toEqual([
      { label: 'Term 1 (Completed)', state: 'completed' },
      { label: 'Term 2 (Completed)', state: 'completed' },
    ]);
    expect(c.running).toEqual({ label: 'Term 3 (Active · Oct 24 – Jan 22 · 67%)', progress: 0.67 });
    expect(capacityBars(sample)).toEqual([
      { label: 'S3 East (19/20)', value: 0.95 },
      { label: 'S3 West (10/12)', value: 10 / 12 },
      { label: 'S4 Science (5/6)', value: 5 / 6 },
    ]);
  });

  it('draws the level’s scale in use and its rubric', () => {
    const g = gradingPanel(sample, oLevel.id);
    expect(g.scale).toBe('O-Level CBC & RACE Scale');
    expect(g.bands.slice(0, 4)).toEqual([
      { label: 'A+', line: '(91–100%) · Exceptional' },
      { label: 'A', line: '(80–90%) · Exceeding' },
      { label: 'B', line: '(65–79%) · Satisfactory' },
      { label: 'C', line: '(50–64%) · Elementary' },
    ]);
    expect(g.rubric).toEqual({ name: 'RACE Rubric Active', areas: 'Relevance · Accuracy · Coherence · Excellence' });
    expect(g.passNote).toBe('Pass mark 50% · Maple mastery 80%');
  });

  it('sums each level up for the overview', () => {
    const o = overview(sample);
    expect(o.map((r) => r.level)).toEqual(['Primary', 'O-Level', 'A-Level']);
    expect(o[1]).toEqual({ id: oLevel.id, level: 'O-Level', classes: 'S1–S4', streams: 6, learners: 34, seats: '34/158', subjects: 15, scale: 'O-Level CBC & RACE Scale', rubric: 'RACE Rubric' });
  });

  it('says so when a level has no scale or rubric yet', () => {
    const g = gradingPanel({ ...sample, scales: [], frameworks: [] }, oLevel.id);
    expect(g.scale).toBe('No grading scale in use');
    expect(g.bands).toEqual([]);
    expect(g.rubric).toBeNull();
  });

  it('says what an import from the template added, or that nothing was missing', () => {
    expect(importedLine({ scales: 2, frameworks: 1 })).toBe('Added 2 grading scales and 1 competency rubric from Maple’s template.');
    expect(importedLine({ scales: 1, frameworks: 0 })).toBe('Added 1 grading scale from Maple’s template.');
    expect(importedLine({ scales: 0, frameworks: 3 })).toBe('Added 3 competency rubrics from Maple’s template.');
    expect(importedLine({ scales: 0, frameworks: 0 })).toBe('Every level already has a grading scale and a rubric. Nothing was added.');
  });
});
